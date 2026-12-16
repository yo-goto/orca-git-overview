import type { PrOutcome, OpenOutcome, WriteOutcome } from '../../protocol/protocol';

import { prNameStatusArgs, prPatchArgs } from '../../core/git/args';
import { capDiff, parseNameStatus } from '../../core/git/parse';
import type { Hash, RelPath, RepoDir } from '../../core/git/types';
import { isNodeId, prDescriptionMarkdown, prFileDiff, unpushedCount } from '../../core/pr';

import { assertHash, assertRel } from '../args';
import { assertPrNumber, readPullRequest, readPrDescription, readPrDiff, writeFileViewed } from '../gh';
import { cappedDiff, git } from '../git';
import { openPreviewFile, showPreview } from '../preview';
import { findWorkspace } from '../workspace';

import type { HandlerContext } from './context';

type PrFileRange = { readonly base: Hash; readonly head: Hash; readonly file: RelPath };

/** `undefined` if the repo cannot tell: a commit not fetched, a shallow clone, or a file it sees unchanged. */
const localPrDiff = async (repo: RepoDir, { base, head, file }: PrFileRange) => {
  try {
    const list = await git(repo, ['-c', 'core.quotepath=false', ...prNameStatusArgs({ base, head })]);
    const entry = parseNameStatus(list).find((f) => f.path === file);
    if (entry === undefined) return;
    const paths = entry.origPath === undefined ? [file] : [assertRel(entry.origPath), file];
    return await cappedDiff(repo, prPatchArgs({ base, head, paths }));
  } catch {
    return;
  }
};

const remotePrDiff = async (repo: RepoDir, number: number, file: string) => {
  const selected = prFileDiff(await readPrDiff(repo, number), file);
  if (selected === undefined)
    throw new Error('This file is no longer in the pull request. Refresh the Pull request tab.');
  return capDiff(selected);
};

export const registerPr = ({ orca, registry }: HandlerContext): void => {
  registry.handle('repo.pr', async ({ path }): Promise<PrOutcome> => {
    const repo = await registry.assertRepo(path);
    if ((await orca.settings.get('pullRequests')) === 'off') return { ok: false, reason: 'disabled', error: '' };
    const result = await readPullRequest(repo);
    if (!result.ok) return result;
    const count = await git(repo, ['rev-list', '--count', 'HEAD', '--not', assertHash(result.pr.headRefOid)], {
      timeout: 5_000,
    }).catch(() => undefined);
    const unpushed = unpushedCount(count);
    return unpushed === undefined ? result : { ...result, unpushed };
  });
  registry.handle('pr.file.viewed', async ({ path, url, id, file, viewed }): Promise<WriteOutcome> => {
    const repo = await registry.assertRepo(path);
    assertRel(file);
    if (!isNodeId(id)) throw new Error('invalid pull request id');
    if ((await orca.settings.get('pullRequests')) === 'off') throw new Error('Pull requests are disabled in settings');
    return writeFileViewed(repo, { url, id, file, viewed });
  });
  registry.handle('pr.description.open', async ({ path, number }): Promise<OpenOutcome> => {
    const repo = await registry.assertRepo(path);
    if ((await orca.settings.get('pullRequests')) === 'off') throw new Error('Pull requests are disabled in settings');
    const ws = await findWorkspace(orca, path);
    if (!ws) return { opened: false, reason: 'no-workspace' };
    const markdown = prDescriptionMarkdown(await readPrDescription(repo, number), number);
    if (!markdown.ok) throw new Error('GitHub returned an unreadable description');
    return openPreviewFile(orca, { path: repo, m: ws, name: `pr-${number}.md`, content: markdown.value });
  });
  registry.handle('pr.diff.open', async ({ path, number, base, head, file }): Promise<OpenOutcome> => {
    const repo = await registry.assertRepo(path);
    const range = { base: assertHash(base), head: assertHash(head), file: assertRel(file) };
    assertPrNumber(number);
    if ((await orca.settings.get('pullRequests')) === 'off') throw new Error('Pull requests are disabled in settings');
    const ws = await findWorkspace(orca, path);
    if (!ws) return { opened: false, reason: 'no-workspace' };
    const diff = (await localPrDiff(repo, range)) ?? (await remotePrDiff(repo, number, file));
    const payload = { title: `PR #${number}`, file, ...diff };
    return showPreview(orca, { path: repo, m: ws, payload });
  });
};
