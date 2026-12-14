import type { Revocation } from '../../protocol/trust';
export type { Revocation, TrustScope } from '../../protocol/trust';

import { isRecord } from '../unknown';

import { isInside } from './safety';

const absolute = (p: unknown): p is string => typeof p === 'string' && (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p));

export const parseRevocations = (raw: unknown): readonly Revocation[] => {
  if (raw === undefined || raw === '') return [];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: unknown): readonly Revocation[] => {
    if (!isRecord(r) || !absolute(r.path)) return [];
    const worktrees = Array.isArray(r.worktrees) ? r.worktrees.filter(absolute) : [];
    if (r.scope === 'repo' || r.scope === 'tree') return [{ scope: r.scope, path: r.path, worktrees }];
    return r.scope === 'repository' && absolute(r.commonDir)
      ? [{ scope: r.scope, path: r.path, commonDir: r.commonDir, worktrees }]
      : [];
  });
};

export const revokesPath = (rule: Revocation, real: string): boolean =>
  rule.scope === 'tree' ? isInside(real, rule.path) : real === rule.path;

export const matchingRevocation = (
  rules: readonly Revocation[],
  real: string,
  commonDir?: string,
): Revocation | undefined =>
  rules.find((r) => revokesPath(r, real) || (r.scope === 'repository' && r.commonDir === commonDir));

export const sameRevocation = (a: Revocation, b: Revocation): boolean =>
  a.scope === b.scope &&
  a.path === b.path &&
  (a.scope !== 'repository' || (b.scope === 'repository' && a.commonDir === b.commonDir));
