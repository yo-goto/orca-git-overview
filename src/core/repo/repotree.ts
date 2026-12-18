import type { RepoStatus } from '../../protocol/protocol';

import { groupBy } from '../group';
import type { SemanticStatus } from '../status';

import { dirtyCount } from './summary';

export type FolderGroup = {
  readonly name: string;
  readonly path: string;
  readonly folderGroups: readonly FolderGroup[];
  readonly repos: readonly RepoNode[];
};

/** A repo and what lies inside its folder. */
export type RepoNode = {
  readonly repo: RepoStatus;
  readonly nested: FolderGroup;
};

export const byDirtyThenName = (a: RepoStatus, b: RepoStatus): number =>
  dirtyCount(b) - dirtyCount(a) || a.name.localeCompare(b.name);

export const leafName = (r: RepoStatus): string => r.name.split(/[\\/]/).filter(Boolean).pop() ?? r.name;

// Both the name and the folder have to agree. The root repo is labeled with its folder name, and a repo outside
// the root with its own, so a name prefix alone would give them repos that lie elsewhere.
const holds = (outer: RepoStatus, inner: RepoStatus): boolean => {
  const rest = inner.name.slice(outer.name.length);
  return inner.name.startsWith(outer.name) && /^[\\/]/.test(rest) && inner.path === outer.path + rest;
};

const parentOf = (repo: RepoStatus, repos: readonly RepoStatus[]): RepoStatus | undefined =>
  repos
    .filter((other) => holds(other, repo))
    .sort((a, b) => b.name.length - a.name.length)
    .at(0);

const segments = (name: string): readonly string[] => name.split(/[\\/]/).filter(Boolean);

type Placed = {
  readonly parts: readonly string[];
  readonly node: RepoNode;
};

const place = (name: string, path: string, entries: readonly Placed[]): FolderGroup => {
  const folderGroups = groupBy(
    entries.filter((e) => e.parts.length > 0),
    (e) => e.parts[0] ?? '',
  );
  return {
    name,
    path,
    repos: entries.filter((e) => e.parts.length === 0).map((e) => e.node),
    folderGroups: [...folderGroups].map(([part, list]) =>
      place(
        part,
        path ? `${path}/${part}` : part,
        list.map((e) => ({ parts: e.parts.slice(1), node: e.node })),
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
    repos: [...g.repos].sort((a, b) => byDirtyThenName(a.repo, b.repo)),
  };
};

const collapse = (name: string, g: FolderGroup): FolderGroup => {
  const [only] = g.folderGroups;
  return g.repos.length === 0 && g.folderGroups.length === 1 && only
    ? collapse(`${name}/${only.name}`, only)
    : { ...g, name };
};

type Parented = {
  readonly repo: RepoStatus;
  readonly parent: RepoStatus | undefined;
};

// The tree of what lies directly in `parent`, or in the root without one.
const treeOf = (parent: RepoStatus | undefined, all: readonly Parented[]): FolderGroup => {
  const base = segments(parent?.name ?? '');
  const entries = all
    .filter((e) => e.parent === parent)
    .map(({ repo }) => ({
      parts: segments(repo.name).slice(base.length, -1),
      node: { repo, nested: treeOf(repo, all) },
    }));
  return finish(place(parent?.name ?? '', base.join('/'), entries));
};

export const repoTree = (repos: readonly RepoStatus[]): FolderGroup =>
  treeOf(
    undefined,
    repos.map((repo) => ({ repo, parent: parentOf(repo, repos) })),
  );

export const folderGroupRepos = (g: FolderGroup): readonly RepoStatus[] => [
  ...g.repos.flatMap((n) => [n.repo, ...folderGroupRepos(n.nested)]),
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
