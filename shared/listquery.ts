import { type BookmarkView } from './bookmarks';
import { RANK } from './explorer';
import { isRecord } from './unknown';

export type ListTab = 'changes' | 'explorer' | 'bookmarks';
export type SortKey = 'path' | 'name' | 'ext' | 'status';
export type Sorts = Record<ListTab, SortKey>;

export const SORT_KEYS: readonly SortKey[] = ['path', 'name', 'ext', 'status'];
const LIST_TABS: readonly ListTab[] = ['changes', 'explorer', 'bookmarks'];

export const DEFAULT_SORTS: Sorts = { changes: 'path', explorer: 'path', bookmarks: 'path' };

export function parseSorts(v: unknown): Sorts {
  const raw = isRecord(v) && !Array.isArray(v) ? v : {};
  const out = { ...DEFAULT_SORTS };
  for (const tab of LIST_TABS) {
    const key = SORT_KEYS.find((k) => k === raw[tab]);
    if (key) out[tab] = key;
  }
  return out;
}

const terms = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

export function matchesQuery(path: string, query: string): boolean {
  const p = path.toLowerCase();
  return terms(query).every((w) => p.includes(w));
}

export const filterFiles = <T extends { path: string }>(files: T[], query: string): T[] =>
  terms(query).length ? files.filter((f) => matchesQuery(f.path, query)) : files;

export const filterDirs = (dirs: string[], query: string): string[] =>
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

const rankOf = (code: string | null | undefined): number => (code ? (RANK[code] ?? 0) : -1);

type Sortable = { path: string; code?: string | null };

const byPath = (a: Sortable, b: Sortable): number => a.path.localeCompare(b.path);
const byName = (a: Sortable, b: Sortable): number => baseName(a.path).localeCompare(baseName(b.path));

const COMPARE: Record<SortKey, (a: Sortable, b: Sortable) => number> = {
  path: byPath,
  name: (a, b) => byName(a, b) || byPath(a, b),
  ext: (a, b) => extOf(a.path).localeCompare(extOf(b.path)) || byName(a, b) || byPath(a, b),
  status: (a, b) => rankOf(b.code) - rankOf(a.code) || byPath(a, b),
};

export const sortFiles = <T extends Sortable>(files: T[], key: SortKey): T[] => [...files].sort(COMPARE[key]);

export function refineBookmarks(views: BookmarkView[], query: string, key: SortKey): BookmarkView[] {
  const searching = terms(query).length > 0;
  const out: BookmarkView[] = [];
  for (const b of views) {
    const files = sortFiles(filterFiles(b.files, query), key);
    if (searching && (b.missing || !b.dir ? !matchesQuery(b.path, query) : files.length === 0)) continue;
    out.push({ ...b, files });
  }
  return sortFiles(out, key);
}
