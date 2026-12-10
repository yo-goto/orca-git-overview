import { stronger, type ExplorerFile } from './explorer';

export type Bookmarks = Record<string, string[]>;

export interface BookmarkView {
  path: string;
  dir: boolean;
  missing: boolean;
  code: string | null;
  files: ExplorerFile[];
}

export function toggleBookmark(list: string[], path: string): string[] {
  return list.includes(path) ? list.filter((p) => p !== path) : [...list, path].sort((a, b) => a.localeCompare(b));
}

export function parseBookmarks(v: unknown): Bookmarks {
  const out: Bookmarks = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [repo, list] of Object.entries(v)) {
    if (!Array.isArray(list)) continue;
    const paths = list.filter((p): p is string => typeof p === 'string');
    if (paths.length) out[repo] = paths;
  }
  return out;
}

export function bookmarkViews(list: string[], files: ExplorerFile[], onlyChanged: boolean): BookmarkView[] {
  const out: BookmarkView[] = [];
  for (const path of list) {
    const dir = path.endsWith('/');
    const all = files.filter((f) => (dir ? f.path.startsWith(path) : f.path === path));
    const code = all.reduce<string | null>((c, f) => (f.code ? stronger(c, f.code) : c), null);
    const shown = onlyChanged ? all.filter((f) => f.code) : all;
    if (onlyChanged && !dir && all.length && !shown.length) continue;
    out.push({ path, dir, missing: all.length === 0, code, files: shown });
  }
  return out;
}

export function toggleRepoBookmark(all: Bookmarks, repo: string, path: string): Bookmarks {
  const { [repo]: current = [], ...rest } = all;
  const list = toggleBookmark(current, path);
  return list.length ? { ...rest, [repo]: list } : rest;
}

export function bookmarksPlaceholder(count: number, treeLoaded: boolean): 'noBookmarks' | 'loading' | null {
  if (count === 0) return 'noBookmarks';
  return treeLoaded ? null : 'loading';
}
