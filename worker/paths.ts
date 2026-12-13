import { realpath } from 'node:fs/promises';
import { join, sep } from 'node:path';

/** An untracked file must not leave the repo through a folder symlink. */
export const assertInside = async (repo: string, file: string): Promise<void> => {
  const [base, target] = await Promise.all([realpath(repo), realpath(join(repo, file))]);
  if (target !== base && !target.startsWith(base + sep)) throw new Error('path outside the repository');
};
