import type { RepoStatus } from '../src/protocol';
import { dirtyCount } from './summary';

export interface RepoGroup {
  name: string;
  path: string;
  groups: RepoGroup[];
  repos: RepoStatus[];
}

export const byDirtyThenName = (a: RepoStatus, b: RepoStatus): number =>
  dirtyCount(b) - dirtyCount(a) || a.name.localeCompare(b.name);

export const leafName = (r: RepoStatus): string =>
  r.name.split(/[\\/]/).filter(Boolean).pop() ?? r.name;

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
      cur = cur.groups[0];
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

export const groupRepos = (g: RepoGroup): RepoStatus[] => [
  ...g.repos,
  ...g.groups.flatMap(groupRepos),
];
