import { delimiter } from 'node:path';

import type { WriteOutcome } from '../../protocol/protocol';

import { appendTrustedDir, insideAny } from '../../core/git/safety';
import { errorMessage } from '../../core/unknown';

import { trustedRoots, trustTarget } from '../scan';

import type { HandlerContext } from './context';

export const registerRepos = ({ orca, registry, updateStatusBar }: HandlerContext): void => {
  const { assertRepo } = registry;

  orca.panels.handle('repos.list', async () => {
    const t0 = Date.now();
    const { root, source, workspacePath, blocked, repos, skipped } = await registry.scan();
    void updateStatusBar(repos);
    return { root, source, workspacePath, blocked, repos, skipped, tookMs: Date.now() - t0 };
  });

  orca.panels.handle('repo.status', async ({ path }) => {
    const repo = await assertRepo(path);
    const { status, repos } = await registry.reread(repo);
    void updateStatusBar(repos);
    return status;
  });

  orca.panels.handle('trust.add', async ({ path }): Promise<WriteOutcome> => {
    try {
      const dir = await trustTarget(path);
      if (!insideAny(dir, await trustedRoots(orca))) {
        const dirs = await orca.settings.get('trustedDirs');
        const raw = typeof dirs === 'string' ? dirs : '';
        await orca.settings.set('trustedDirs', appendTrustedDir(raw, dir, delimiter));
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  });
};
