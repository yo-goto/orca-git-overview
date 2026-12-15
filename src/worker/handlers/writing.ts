import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { BranchDeletion, RemoveWorktreeOutcome, UndoOutcome, WriteOutcome } from '../../protocol/protocol';

import { isRefName, switchArgs, switchedName } from '../../core/git/args';
import { gitErrorLine, parseHeadCommit } from '../../core/git/parse';
import { parseWorktreesZ } from '../../core/git/safety';
import type { RefName } from '../../core/git/types';
import { removalPlan } from '../../core/git/worktree';
import { t } from '../../core/i18n/i18n';
import { newEntryPath } from '../../core/repo/newentry';
import { nonEmpty } from '../../core/text';
import { errorField, errorMessage, errorText } from '../../core/unknown';

import { assertRel, discardArgs, stageArgs } from '../args';
import { fetchSlot, git } from '../git';
import { fsIO } from '../operations';
import { assertInside } from '../paths';
import { system } from '../system';

import type { HandlerContext } from './context';

export const registerWriting = ({ registry, updateStatusBar }: HandlerContext): void => {
  const { assertRepo } = registry;

  // `git branch -d` checks the branch against the HEAD of the worktree it runs in (or against its upstream), so
  // a branch merged only into dev is kept when run from main: try each other worktree until one accepts.
  const deleteMergedBranch = async (branch: RefName, others: readonly string[]): Promise<BranchDeletion> => {
    let reason: string | undefined;
    for (const other of others) {
      const dir = await assertRepo(other).catch(() => undefined);
      if (dir === undefined) continue;
      try {
        await git(dir, ['branch', '-d', branch], { mode: 'write' });
        return { deleted: true };
      } catch (e) {
        reason ??= gitErrorLine(errorMessage(e));
      }
    }
    return { deleted: false, reason: reason ?? t('branchNoWorktreeLeft') };
  };

  registry.handle('worktree.remove', async ({ path, deleteBranch }): Promise<RemoveWorktreeOutcome> => {
    const repo = await assertRepo(path);
    const real = await fsIO(() => realpath(repo));
    const plan = removalPlan(parseWorktreesZ(await git(repo, ['worktree', 'list', '--porcelain', '-z'])), real);
    if (!plan.ok)
      throw new Error(plan.error === 'main-worktree' ? 'the main worktree cannot be removed' : 'not a worktree');
    try {
      // Never --force: git refuses local changes, untracked files and a lock, and we report it.
      await git(repo, ['worktree', 'remove', '.'], { mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    const { branch, others } = plan.value;
    return {
      ok: true,
      branch: deleteBranch && branch !== undefined ? await deleteMergedBranch(branch, others) : undefined,
    };
  });

  registry.handle('repo.fetch', async ({ path }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    try {
      await git(repo, ['fetch', '--quiet', '--no-tags'], { timeout: 120_000, slot: fetchSlot, mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    void updateStatusBar();
    return { ok: true };
  });

  registry.handle('file.stage', async ({ path, files, op }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    const args = stageArgs(op, files);
    if (op === 'stage')
      await Promise.all(
        files.map((f) =>
          assertInside(repo, f).catch((e: { code?: string }) => {
            if (e.code !== 'ENOENT') throw e;
          }),
        ),
      );
    try {
      await git(repo, args, { mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    return { ok: true };
  });

  registry.handle('file.discard', async ({ path, files, changeGroup }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    const args = discardArgs(changeGroup, files);
    if (changeGroup === 'untracked') await Promise.all(files.map((f) => assertInside(repo, dirname(f))));
    try {
      await git(repo, args, { mode: 'write' });
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
    return { ok: true };
  });

  registry.handle('file.create', async ({ path, file, kind }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parts = target.value.split('/');
    const existing = async (n: number): Promise<number> =>
      n > 0 && !(await fsIO(() => lstat(join(repo, ...parts.slice(0, n)))).catch(() => undefined))
        ? existing(n - 1)
        : n;
    await assertInside(repo, parts.slice(0, await existing(parts.length - 1)).join('/') || '.');
    const full = join(repo, target.value);
    try {
      await fsIO(() => mkdir(dirname(full), { recursive: true }));
      if (kind === 'dir') await fsIO(() => mkdir(full));
      else await fsIO(() => writeFile(full, '', { flag: 'wx' }));
    } catch (e) {
      if (errorField(e, 'code') === 'EEXIST') return { ok: false, error: t('createExists', { path: target.value }) };
      return { ok: false, error: errorMessage(e) };
    }
    return { ok: true };
  });

  registry.handle('file.trash', async ({ path, file }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    const target = newEntryPath('', assertRel(file));
    if (!target.ok) throw new Error('invalid path');
    const parent = dirname(target.value);
    await assertInside(repo, parent);
    const full = join(await fsIO(() => realpath(join(repo, parent))), basename(target.value));
    if (!(await fsIO(() => lstat(full)).catch(() => undefined)))
      return { ok: false, error: t('trashMissing', { path: target.value }) };
    try {
      await system.trash(full);
    } catch (e) {
      return { ok: false, error: errorField(e, 'code') === 'ENOENT' ? t('trashUnavailable') : errorMessage(e) };
    }
    return { ok: true };
  });

  registry.handle('repo.commit', async ({ path, message }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    const text = message.trim();
    if (!text) return { ok: false, error: t('commitEmpty') };
    try {
      await git(repo, ['commit', `--message=${text}`], { timeout: 120_000, mode: 'write' });
    } catch (e) {
      return {
        ok: false,
        error: gitErrorLine(nonEmpty(errorText(e, 'stderr')) ?? nonEmpty(errorText(e, 'stdout')) ?? errorMessage(e)),
      };
    }
    return { ok: true };
  });

  registry.handle('repo.undoCommit', async ({ path }): Promise<UndoOutcome> => {
    const repo = await assertRepo(path);
    try {
      const head = parseHeadCommit(await git(repo, ['log', '-1', '--format=%P%x00%B']));
      if (head.parents === 0) return { ok: false, error: t('undoFirstCommit') };
      if (head.parents > 1) return { ok: false, error: t('undoMergeCommit') };
      await git(repo, ['reset', '--soft', 'HEAD~1'], { mode: 'write' });
      return { ok: true, message: head.message };
    } catch (e) {
      return { ok: false, error: gitErrorLine(errorMessage(e)) };
    }
  });

  registry.handle('repo.switch', async ({ path, branch, remote }) => {
    // Never --force/--discard-changes: if the working tree conflicts, git refuses and we report it.
    const repo = await assertRepo(path);
    if (!isRefName(branch)) return { ok: false, message: t('switchFailed') };
    const args = switchArgs(branch, remote);
    try {
      await git(repo, args, { mode: 'write' });
      return {
        ok: true,
        message: t('switchedTo', { name: switchedName(branch, remote) }),
      };
    } catch (e) {
      return {
        ok: false,
        message: (nonEmpty(errorText(e, 'stderr')) ?? nonEmpty(errorText(e, 'message')) ?? t('switchFailed')).trim(),
      };
    }
  });
};
