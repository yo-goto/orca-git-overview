import { lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { OpenOutcome, WriteOutcome } from '../../protocol/protocol';

import { t } from '../../core/i18n/i18n';
import { agentRef } from '../../core/repo/explorer';
import { newEntryPath } from '../../core/repo/newentry';
import { errorMessage } from '../../core/unknown';

import { assertRel, commitDiffArgs, diffArgs } from '../args';
import { cappedDiff } from '../git';
import { fsIO, io, operationOptions } from '../operations';
import { nativeDiff } from '../orca-cli';
import { assertInside } from '../paths';
import { showPreview } from '../preview';
import { system } from '../system';
import { findWorkspace, inWorkspace, pickActive, showWorkspace } from '../workspace';

import { agentTargets } from './agents';
import type { HandlerContext } from './context';

export const registerOpening = ({ orca, registry }: HandlerContext): void => {
  const { assertRepo } = registry;

  registry.handle('file.open', async ({ repoPath, file }): Promise<OpenOutcome> => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(orca, repoPath);
    if (!m) return { opened: false, reason: 'no-workspace' };
    await io(() =>
      orca.host.call(
        'editor.open',
        {
          workspaceId: m.ws.id,
          path: inWorkspace(m, file),
        },
        operationOptions(),
      ),
    );
    return { opened: true };
  });

  registry.handle('file.reveal', async ({ repoPath, file }): Promise<OpenOutcome> => {
    await assertRepo(repoPath);
    assertRel(file);
    const m = await showWorkspace(orca, repoPath);
    if (!m) return { opened: false, reason: 'no-workspace' };
    if (orca.host.has('commands.run')) {
      await io(() => orca.host.call('commands.run', { action: 'sidebar.explorer.toggle' }, operationOptions()));
    }
    await io(() =>
      orca.host.call(
        'editor.open',
        {
          workspaceId: m.ws.id,
          path: inWorkspace(m, file),
        },
        operationOptions(),
      ),
    );
    return { opened: true };
  });

  registry.handle('file.revealInFinder', async ({ path, file }): Promise<WriteOutcome> => {
    const repo = await assertRepo(path);
    let full: string = repo;
    if (file !== '') {
      const target = newEntryPath('', assertRel(file));
      if (!target.ok) throw new Error('invalid path');
      full = join(repo, target.value);
      if (!(await fsIO(() => lstat(full)).catch(() => undefined)))
        return { ok: false, error: t('trashMissing', { path: target.value }) };
      // The parent, not the target: a symlink is selected itself, never what it points to.
      await assertInside(repo, dirname(target.value));
    }
    try {
      await system.reveal(full);
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
    return { ok: true };
  });

  registry.handle('repo.open', async ({ path }): Promise<OpenOutcome> => {
    await assertRepo(path);
    return (await showWorkspace(orca, path)) ? { opened: true } : { opened: false, reason: 'no-workspace' };
  });

  registry.handle(
    'file.diff.open',
    async ({ path, file, changeGroup, engine, hash, origFile }): Promise<OpenOutcome> => {
      const repo = await assertRepo(path);
      assertRel(file);
      const ws = await findWorkspace(orca, path);
      if (!ws) return { opened: false, reason: 'no-workspace' };
      if (hash !== undefined && hash !== '') {
        const { diff, truncated } = await cappedDiff(repo, commitDiffArgs(hash, file, origFile));
        return showPreview(orca, { path: repo, m: ws, payload: { title: hash.slice(0, 10), file, diff, truncated } });
      }
      if (engine === 'native' && (await nativeDiff(path, file, changeGroup)) === 'ok') return { opened: true };
      if (changeGroup === 'untracked') await assertInside(path, file);
      const { diff, truncated } = await cappedDiff(repo, diffArgs(file, changeGroup));
      return showPreview(orca, { path: repo, m: ws, payload: { title: changeGroup, file, diff, truncated } });
    },
  );

  registry.handle('file.sendToAgent', async ({ repoPath, file, terminalId }) => {
    await assertRepo(repoPath);
    assertRel(file);
    if (!(await agentTargets(orca)).agents.some((a) => a.terminalId === terminalId)) throw new Error('agent not found');
    const active = await pickActive(orca).catch(() => undefined);
    const { accepted } = await io(() =>
      orca.host.call(
        'terminal.sendText',
        {
          terminalId,
          text: `${agentRef(active?.kind === 'found' ? active.ws.path : '', join(repoPath, file))} `,
        },
        operationOptions(),
      ),
    );
    return { accepted };
  });
};
