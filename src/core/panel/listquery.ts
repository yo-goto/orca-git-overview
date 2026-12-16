import { type BookmarkView } from '../repo/bookmarks';
import { RANK } from '../repo/explorer';
import { isRecord } from '../unknown';

export type ListTab = 'changes' | 'explorer' | 'bookmarks';
/** The tabs whose search box can also search the contents of the files. */
export type SearchTab = Exclude<ListTab, 'changes'>;
export type SearchMode = 'path' | 'content';
export const SORT_KEYS = ['path', 'name', 'ext', 'status'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type Sorts = Readonly<Record<ListTab, SortKey>>;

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

/** A bookmarked folder ends with `/` and covers everything under it. */
export const filterBookmarked = <T extends { readonly path: string }>(
  files: readonly T[],
  bookmarks: readonly string[],
): readonly T[] => files.filter((f) => bookmarks.some((b) => (b.endsWith('/') ? f.path.startsWith(b) : f.path === b)));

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

const rankOf = (statusLetter: string | undefined): number =>
  statusLetter !== undefined ? (RANK[statusLetter] ?? 0) : -1;

type Sortable = { readonly path: string; readonly statusLetter?: string | undefined };

const byPath = (a: Sortable, b: Sortable): number => a.path.localeCompare(b.path);
const byName = (a: Sortable, b: Sortable): number => baseName(a.path).localeCompare(baseName(b.path));

const COMPARE: Readonly<Record<SortKey, (a: Sortable, b: Sortable) => number>> = {
  path: byPath,
  name: (a, b) => byName(a, b) || byPath(a, b),
  ext: (a, b) => extOf(a.path).localeCompare(extOf(b.path)) || byName(a, b) || byPath(a, b),
  status: (a, b) => rankOf(b.statusLetter) - rankOf(a.statusLetter) || byPath(a, b),
};

export const sortFiles = <T extends Sortable>(files: readonly T[], key: SortKey): readonly T[] =>
  [...files].sort(COMPARE[key]);

const refine = (
  views: readonly BookmarkView[],
  match: ((path: string) => boolean) | undefined,
  key: SortKey,
): readonly BookmarkView[] => {
  const refined = views.flatMap((b) => {
    const files = sortFiles(match ? b.files.filter((f) => match(f.path)) : b.files, key);
    if (match && (b.missing || !b.dir ? !match(b.path) : files.length === 0)) return [];
    return [{ ...b, files }];
  });
  return sortFiles(refined, key);
};

export const refineBookmarks = (views: readonly BookmarkView[], query: string, key: SortKey): readonly BookmarkView[] =>
  refine(views, terms(query).length ? (p) => matchesQuery(p, query) : undefined, key);

/** Only the bookmarked files found by the content search, and the bookmarks holding one. */
export const bookmarksWithHits = (
  views: readonly BookmarkView[],
  hits: ReadonlySet<string>,
  key: SortKey,
): readonly BookmarkView[] => refine(views, (p) => hits.has(p), key);
