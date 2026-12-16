import { err, ok, type Result } from '../result';

import { isRefName } from './args';
import type { WorktreeEntry } from './safety';
import type { RefName } from './types';

export type WorktreeRole = 'main' | 'linked';

// `git worktree list` puts the main worktree first; a bare repo has none, and its entry is no worktree.
export const worktreeRole = (entries: readonly WorktreeEntry[], path: string): WorktreeRole | undefined => {
  const at = entries.findIndex((e) => !e.bare && e.path === path);
  if (at === -1) return undefined;
  return at === 0 ? 'main' : 'linked';
};

export type RemovalPlan = {
  readonly branch: RefName | undefined;
  /** The other worktrees, main first: where `git branch -d` is tried after the removal. */
  readonly others: readonly string[];
};

export type RemovalRefusal = 'main-worktree' | 'not-listed';

export const removalPlan = (entries: readonly WorktreeEntry[], path: string): Result<RemovalPlan, RemovalRefusal> => {
  const role = worktreeRole(entries, path);
  if (role === undefined) return err('not-listed');
  if (role === 'main') return err('main-worktree');
  return ok({
    branch: [entries.find((e) => e.path === path)?.branch].find(isRefName),
    others: entries.filter((e) => !e.bare && !e.prunable && e.path !== path).map((e) => e.path),
  });
};
