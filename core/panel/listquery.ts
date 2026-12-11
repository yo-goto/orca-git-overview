import { type BookmarkView } from '../repo/bookmarks';
import { RANK } from '../repo/explorer';
import { isRecord } from '../unknown';

export type ListTab = 'changes' | 'explorer' | 'bookmarks';
export type SortKey = 'path' | 'name' | 'ext' | 'status';
export type Sorts = Readonly<Record<ListTab, SortKey>>;

export const SORT_KEYS: readonly SortKey[] = ['path', 'name', 'ext', 'status'];

export const DEFAULT_SORTS: Sorts = { changes: 'path', explorer: 'path', bookmarks: 'path' };

export const parseSorts = (v: unknown): Sorts => {
  const raw = isRecord(v) && !Array.isArray(v) ? v : {};
  const pick = (tab: ListTab): SortKey => SORT_KEYS.find((k) => k === raw[tab]) ?? DEFAULT_SORTS[tab];
  return { changes: pick('changes'), explorer: pick('explorer'), bookmarks: pick('bookmarks') };
};

const terms = (query: string): readonly string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

export const matchesQuery = (path: string, query: string): boolean => {
  const p = path.toLowerCase();
  return terms(query).every((w) => p.includes(w));
};

export const filterFiles = <T extends { readonly path: string }>(files: readonly T[], query: string): readonly T[] =>
  terms(query).length ? files.filter((f) => matchesQuery(f.path, query)) : files;

export const filterDirs = (dirs: readonly string[], query: string): readonly string[] =>
  terms(query).length ? dirs.filter((d) => matchesQuery(d, query)) : dirs;

const baseName = (path: string): string => {
  const p = path.endsWith('/') ? path.slice(0, -1) : path;
  return p.slice(p.lastIndexOf('/') + 1);
};

const extOf = (path: string): string => {
  if (path.endsWith('/')) return '';
  const name = baseName(path);
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
};

const rankOf = (code: string | undefined): number => (code !== undefined ? (RANK[code] ?? 0) : -1);

type Sortable = { readonly path: string; readonly code?: string | undefined };

const byPath = (a: Sortable, b: Sortable): number => a.path.localeCompare(b.path);
const byName = (a: Sortable, b: Sortable): number => baseName(a.path).localeCompare(baseName(b.path));

const COMPARE: Readonly<Record<SortKey, (a: Sortable, b: Sortable) => number>> = {
  path: byPath,
  name: (a, b) => byName(a, b) || byPath(a, b),
  ext: (a, b) => extOf(a.path).localeCompare(extOf(b.path)) || byName(a, b) || byPath(a, b),
  status: (a, b) => rankOf(b.code) - rankOf(a.code) || byPath(a, b),
};

export const sortFiles = <T extends Sortable>(files: readonly T[], key: SortKey): readonly T[] =>
  [...files].sort(COMPARE[key]);

export const refineBookmarks = (
  views: readonly BookmarkView[],
  query: string,
  key: SortKey,
): readonly BookmarkView[] => {
  const searching = terms(query).length > 0;
  const refined = views.flatMap((b) => {
    const files = sortFiles(filterFiles(b.files, query), key);
    if (searching && (b.missing || !b.dir ? !matchesQuery(b.path, query) : files.length === 0)) return [];
    return [{ ...b, files }];
  });
  return sortFiles(refined, key);
};
