import { isRecord } from '../unknown';

import { stronger, type ExplorerFile } from './explorer';

export type Bookmarks = Readonly<Record<string, readonly string[]>>;

export type BookmarkView = {
  readonly path: string;
  readonly dir: boolean;
  readonly missing: boolean;
  readonly code: string | undefined;
  readonly files: readonly ExplorerFile[];
};

export const toggleBookmark = (list: readonly string[], path: string): readonly string[] => {
  return list.includes(path) ? list.filter((p) => p !== path) : [...list, path].sort((a, b) => a.localeCompare(b));
};

export const parseBookmarks = (v: unknown): Bookmarks => {
  if (!isRecord(v) || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([repo, list]: readonly [string, unknown]) => {
      const paths = Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : [];
      return paths.length ? [[repo, paths] as const] : [];
    }),
  );
};

type BookmarkTree = { readonly files: readonly ExplorerFile[]; readonly dirs?: readonly string[] };

export const bookmarkViews = (
  list: readonly string[],
  { files, dirs = [] }: BookmarkTree,
  onlyChanged: boolean,
): readonly BookmarkView[] => {
  return list.flatMap((path) => {
    const dir = path.endsWith('/');
    const all = files.filter((f) => (dir ? f.path.startsWith(path) : f.path === path));
    const code = all.reduce<string | undefined>((c, f) => (f.code !== undefined ? stronger(c, f.code) : c), undefined);
    const shown = onlyChanged ? all.filter((f) => f.code !== undefined) : all;
    if (onlyChanged && !dir && all.length && !shown.length) return [];
    const missing = all.length === 0 && !(dir && dirs.some((d) => d.startsWith(path)));
    return [{ path, dir, missing, code, files: shown }];
  });
};

export const toggleRepoBookmark = (all: Bookmarks, repo: string, path: string): Bookmarks => {
  const { [repo]: current = [], ...rest } = all;
  const list = toggleBookmark(current, path);
  return list.length ? { ...rest, [repo]: list } : rest;
};
