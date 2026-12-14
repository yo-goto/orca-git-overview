import { realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';

import { fsIO } from './operations';

/** An untracked file must not leave the repo through a folder symlink. */
export const assertInside = async (repo: string, file: string): Promise<void> => {
  const [base, target] = await Promise.all([fsIO(() => realpath(repo)), fsIO(() => realpath(join(repo, file)))]);
  if (target !== base && !target.startsWith(base + sep)) throw new Error('path outside the repository');
};
