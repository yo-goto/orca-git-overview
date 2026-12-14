import type { RepoStatus } from '../../protocol/protocol';

import { groupBy } from '../group';
import type { SemanticStatus } from '../status';

import { dirtyCount } from './summary';

export type FolderGroup = {
  readonly name: string;
  readonly path: string;
  readonly folderGroups: readonly FolderGroup[];
  readonly repos: readonly RepoStatus[];
};

export const byDirtyThenName = (a: RepoStatus, b: RepoStatus): number =>
  dirtyCount(b) - dirtyCount(a) || a.name.localeCompare(b.name);

export const leafName = (r: RepoStatus): string => r.name.split(/[\\/]/).filter(Boolean).pop() ?? r.name;

type Placed = {
  readonly parts: readonly string[];
  readonly repo: RepoStatus;
};

const place = (name: string, path: string, entries: readonly Placed[]): FolderGroup => {
  const folderGroups = groupBy(
    entries.filter((e) => e.parts.length > 0),
    (e) => e.parts[0] ?? '',
  );
  return {
    name,
    path,
    repos: entries.filter((e) => e.parts.length === 0).map((e) => e.repo),
    folderGroups: [...folderGroups].map(([part, list]) =>
      place(
        part,
        path ? `${path}/${part}` : part,
        list.map((e) => ({ parts: e.parts.slice(1), repo: e.repo })),
      ),
    ),
  };
};

const finish = (g: FolderGroup): FolderGroup => {
  return {
    name: g.name,
    path: g.path,
    folderGroups: g.folderGroups
      .map((child) => finish(collapse(child.name, child)))
      .sort((a, b) => a.name.localeCompare(b.name)),
    repos: [...g.repos].sort(byDirtyThenName),
  };
};

const collapse = (name: string, g: FolderGroup): FolderGroup => {
  const [only] = g.folderGroups;
  return g.repos.length === 0 && g.folderGroups.length === 1 && only
    ? collapse(`${name}/${only.name}`, only)
    : { ...g, name };
};

export const repoTree = (repos: readonly RepoStatus[]): FolderGroup => {
  return finish(
    place(
      '',
      '',
      repos.map((repo) => ({ parts: repo.name.split(/[\\/]/).filter(Boolean).slice(0, -1), repo })),
    ),
  );
};

export const folderGroupRepos = (g: FolderGroup): readonly RepoStatus[] => [
  ...g.repos,
  ...g.folderGroups.flatMap(folderGroupRepos),
];

type RepoFilter = { readonly hidden: ReadonlySet<string>; readonly showHidden: boolean; readonly onlyDirty: boolean };

export const shownRepos = (
  repos: readonly RepoStatus[],
  { hidden, showHidden, onlyDirty }: RepoFilter,
): readonly RepoStatus[] => {
  return repos
    .filter((r) => (showHidden || !hidden.has(r.path)) && (!onlyDirty || dirtyCount(r) > 0))
    .sort(byDirtyThenName);
};

type ScanOutcome = {
  readonly blocked: string;
  readonly root: string;
  readonly source: string;
  readonly skipped: readonly { readonly reason: string }[];
};

export const emptyReason = (
  scan: ScanOutcome,
): 'noTrustedDirs' | 'rootUntrusted' | 'sourceAmbiguous' | 'noTrustedRepos' | 'revokedRepos' | 'noRepos' => {
  if (scan.blocked === 'no-trusted-dirs') return 'noTrustedDirs';
  if (scan.blocked === 'root-untrusted') return 'rootUntrusted';
  if (!scan.root && scan.source === 'ambiguous') return 'sourceAmbiguous';
  if (scan.skipped.some((r) => r.reason === 'trust-revoked')) return 'revokedRepos';
  return scan.skipped.some((r) => r.reason === 'outside-trusted') ? 'noTrustedRepos' : 'noRepos';
};

export type RepoState = 'err' | Extract<SemanticStatus, 'danger' | 'warn' | 'info' | 'ok'>;

export const repoState = (r: RepoStatus): RepoState =>
  r.error !== undefined ? 'err' : r.conflicts ? 'danger' : dirtyCount(r) ? 'warn' : r.behind ? 'info' : 'ok';

export const lastSegment = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export const losesSelection = (
  selected: string | undefined,
  hidden: ReadonlySet<string>,
  showHidden: boolean,
): boolean => !showHidden && selected !== undefined && hidden.has(selected);
