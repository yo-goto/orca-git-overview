import { stat } from 'node:fs/promises';
import { delimiter, join } from 'node:path';

import { fsIO } from './operations';

/** First the PATH folders, then `fallbackDirs` (an app started from the GUI has a short PATH). */
export const findBinary = async (name: string, fallbackDirs: readonly string[]): Promise<string | undefined> => {
  const dirs = [...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...fallbackDirs];
  for (const d of dirs) {
    const b = join(d, process.platform === 'win32' ? `${name}.exe` : name);
    try {
      await fsIO(() => stat(b));
      return b;
    } catch {
      /* next */
    }
  }
  return undefined;
};
