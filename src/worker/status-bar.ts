import type { OrcaWorkerApi } from 'orca/worker';

import type { RepoStatus } from '../protocol/protocol';

import { t } from '../core/i18n/i18n';
import { statusBarState, summarize } from '../core/repo/summary';

import { io, operationOptions } from './operations';
import type { Registry } from './registry';

export type UpdateStatusBar = (repos?: RepoStatus[]) => Promise<void>;

/** Status bar entry: counters of the repos under the root. Never fatal: the panel works without it. */
export const createStatusBar = (orca: OrcaWorkerApi, registry: Registry): UpdateStatusBar => {
  return async (repos) => {
    try {
      const list = repos ?? (await registry.scan()).repos;
      const { text, tone } = statusBarState(summarize(list), t);
      await io(() =>
        orca.host.call(
          'statusBar.update',
          {
            id: 'summary',
            text,
            tone,
            tooltip: t('sbTip'),
          },
          operationOptions(),
        ),
      );
    } catch {
      // status bar not available (older Orca, plugin disabled): ignored
    }
  };
};
