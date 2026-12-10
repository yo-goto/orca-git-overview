import type { RepoStatus } from '../protocol/protocol';
import { dirtyCount } from './summary';

export interface RepoGroup {
  name: string;
  path: string;
  groups: RepoGroup[];
  repos: RepoStatus[];
}

export const byDirtyThenName = (a: RepoStatus, b: RepoStatus): number =>
  dirtyCount(b) - dirtyCount(a) || a.name.localeCompare(b.name);

export const leafName = (r: RepoStatus): string => r.name.split(/[\\/]/).filter(Boolean).pop() ?? r.name;

export function repoTree(repos: RepoStatus[]): RepoGroup {
  const root: RepoGroup = { name: '', path: '', groups: [], repos: [] };
  const dirs = new Map<string, RepoGroup>();
  for (const r of repos) {
    let node = root;
    for (const part of r.name.split(/[\\/]/).filter(Boolean).slice(0, -1)) {
      const path = node.path ? `${node.path}/${part}` : part;
      let next = dirs.get(path);
      if (!next) {
        next = { name: part, path, groups: [], repos: [] };
        dirs.set(path, next);
        node.groups.push(next);
      }
      node = next;
    }
    node.repos.push(r);
  }
  const finish = (g: RepoGroup): RepoGroup => {
    let cur = g;
    let name = g.name;
    while (cur !== root && cur.repos.length === 0 && cur.groups.length === 1) {
      cur = cur.groups[0] ?? cur;
      name += '/' + cur.name;
    }
    return {
      name,
      path: cur.path,
      groups: cur.groups.map(finish).sort((a, b) => a.name.localeCompare(b.name)),
      repos: cur.repos.slice().sort(byDirtyThenName),
    };
  };
  return finish(root);
}

export const groupRepos = (g: RepoGroup): RepoStatus[] => [...g.repos, ...g.groups.flatMap(groupRepos)];

export function shownRepos(
  repos: RepoStatus[],
  { hidden, showHidden, onlyDirty }: { hidden: ReadonlySet<string>; showHidden: boolean; onlyDirty: boolean },
): RepoStatus[] {
  return repos
    .filter((r) => (showHidden || !hidden.has(r.path)) && (!onlyDirty || dirtyCount(r) > 0))
    .sort(byDirtyThenName);
}

export function emptyReason(scan: {
  blocked: string;
  root: string;
  source: string;
  skipped: { reason: string }[];
}): 'noTrustedDirs' | 'rootUntrusted' | 'sourceAmbiguous' | 'noTrustedRepos' | 'noRepos' {
  if (scan.blocked === 'no-trusted-dirs') return 'noTrustedDirs';
  if (scan.blocked === 'root-untrusted') return 'rootUntrusted';
  if (!scan.root && scan.source === 'ambiguous') return 'sourceAmbiguous';
  return scan.skipped.some((r) => r.reason === 'outside-trusted') ? 'noTrustedRepos' : 'noRepos';
}

export type RepoState = 'err' | 'danger' | 'warn' | 'info' | 'ok';

export const repoState = (r: RepoStatus): RepoState =>
  r.error ? 'err' : r.conflicts ? 'danger' : dirtyCount(r) ? 'warn' : r.behind ? 'info' : 'ok';

export const lastSegment = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export const losesSelection = (selected: string | null, hidden: ReadonlySet<string>, showHidden: boolean): boolean =>
  !showHidden && selected !== null && hidden.has(selected);
