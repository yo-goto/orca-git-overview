import type { PrOutcome, OpenOutcome } from '../../protocol/protocol';

import { capDiff } from '../../core/git/parse';
import { prFileDiff, unpushedCount } from '../../core/pr';

import { assertHash, assertRel } from '../args';
import { readPullRequest, readPrDiff } from '../gh';
import { git } from '../git';
import { showPreview } from '../preview';
import { findWorkspace } from '../workspace';

import type { HandlerContext } from './context';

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
  registry.handle('pr.diff.open', async ({ path, number, file }): Promise<OpenOutcome> => {
    const repo = await registry.assertRepo(path);
    assertRel(file);
    if ((await orca.settings.get('pullRequests')) === 'off') throw new Error('Pull requests are disabled in settings');
    const ws = await findWorkspace(orca, path);
    if (!ws) return { opened: false, reason: 'no-workspace' };
    const selected = prFileDiff(await readPrDiff(repo, number), file);
    if (selected === undefined)
      throw new Error('This file is no longer in the pull request. Refresh the Pull request tab.');
    const payload = { title: `PR #${number}`, file, ...capDiff(selected) };
    return showPreview(orca, { path: repo, m: ws, payload });
  });
};
