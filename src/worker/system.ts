import { t } from '../core/i18n/i18n';

import { run } from './git';

export const system = {
  reveal: async (path: string): Promise<void> => {
    // Elsewhere `open` is missing or a different command.
    if (process.platform !== 'darwin') throw new Error(t('finderUnavailable'));
    await run('/usr/bin/open', ['-R', path], { timeout: 60_000 });
  },
  trash: async (path: string): Promise<void> => {
    await run('/usr/bin/trash', [path], { timeout: 60_000 });
  },
};
