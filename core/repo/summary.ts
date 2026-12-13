// Summary of a group of repos: used by the panel (bar at the top) and the worker (status bar).
import type { FetchResult, ReadableRepo, RepoStatus } from '../../protocol/protocol';

import type { Translate } from '../i18n/i18n';

export const isReadable = (r: RepoStatus): r is ReadableRepo => r.error === undefined;

export const dirtyCount = (r: RepoStatus): number =>
  isReadable(r) ? r.staged + r.unstaged + r.untracked + r.conflicts : 0;

export type Summary = {
  readonly total: number;
  /** Repos with at least one local change. */
  readonly dirty: number;
  /** Repos with commits to pull (behind > 0). */
  readonly behind: number;
  /** Repos with commits to push (ahead > 0). */
  readonly ahead: number;
  /** Repos with a conflict in progress. */
  readonly conflicts: number;
  /** Repos that git could not read. */
  readonly errors: number;
  /** Distinct branches among the readable repos (a detached HEAD counts as its own): >1 = group out of line. */
  readonly branches: number;
};

export type BranchGroup = {
  readonly branch: string;
  readonly detached: boolean;
  readonly repos: readonly string[];
};

const groupKey = (r: ReadableRepo): string => (r.detached ? '\0detached' : r.branch);

/** Readable repos grouped by branch (a detached HEAD in a group of its own), the largest first. */
export const branchGroups = (repos: readonly RepoStatus[]): readonly BranchGroup[] => {
  const readable = repos.filter(isReadable);
  const groups = [...new Set(readable.map(groupKey))].flatMap((key) => {
    const members = readable.filter((r) => groupKey(r) === key);
    const [first] = members;
    return first ? [{ branch: first.branch, detached: first.detached, repos: members.map((r) => r.name) }] : [];
  });
  return [...groups].sort((a, b) => b.repos.length - a.repos.length || a.branch.localeCompare(b.branch));
};

/** Multi-line text with the outcome of the fetch of each repo: a heading + one line per repo. */
export const fetchReport = (results: readonly FetchResult[], tookMs: number, t: Translate): string => {
  const failed = results.filter((r) => !r.outcome.ok);
  const head = failed.length
    ? t('fetchFailed', { n: failed.length, total: results.length })
    : t('fetchOk', { total: results.length, ms: tookMs });
  const lines = results.map((r) => (r.outcome.ok ? `✓ ${r.name}` : `✗ ${r.name}: ${r.outcome.error}`));
  return [head, ...lines].join('\n');
};

export const summarize = (repos: readonly RepoStatus[]): Summary => {
  const readable = repos.filter(isReadable);
  const count = (pred: (r: ReadableRepo) => boolean): number => readable.filter(pred).length;
  return {
    total: repos.length,
    dirty: count((r) => dirtyCount(r) > 0),
    behind: count((r) => r.behind > 0),
    ahead: count((r) => r.ahead > 0),
    conflicts: count((r) => r.conflicts > 0),
    errors: repos.length - readable.length,
    branches: branchGroups(repos).length,
  };
};

export type Tone = 'neutral' | 'success' | 'warning' | 'danger';

/** Status bar entry: short text (max 64 characters for Orca) and tone. */
export const statusBarState = (s: Summary, t: Translate): { readonly text: string; readonly tone: Tone } => {
  if (s.total === 0) return { text: t('sbNone'), tone: 'neutral' };
  const parts = [
    s.errors ? t('sbErrors', { n: s.errors }) : '',
    s.conflicts ? t('sbConflicts', { n: s.conflicts }) : '',
    s.dirty ? t('sbDirty', { n: s.dirty }) : '',
    s.behind ? t('sbBehind', { n: s.behind }) : '',
  ].filter(Boolean);
  if (parts.length === 0)
    return {
      text: s.total === 1 ? t('sbClean1') : t('sbClean', { n: s.total }),
      tone: 'success',
    };
  return {
    text: parts.join(' · ').slice(0, 64),
    tone: s.errors || s.conflicts ? 'danger' : 'warning',
  };
};
