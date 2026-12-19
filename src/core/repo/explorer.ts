import type { ChangedFile } from '../../protocol/protocol';

export type ExplorerFile = {
  readonly path: string;
  readonly statusLetter: string | undefined;
};

export const RANK: Readonly<Record<string, number>> = { U: 7, D: 6, A: 5, '?': 4, R: 3, C: 3, T: 2, M: 1 };

export const stronger = (a: string | undefined, b: string): string =>
  a !== undefined && (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b;

const rank = (statusLetter: string): number => RANK[statusLetter] ?? 0;

/** The strongest statusLetter of each key; on a tie the first one wins, as with `stronger`. */
const strongest = (entries: readonly (readonly [string, string])[]): ReadonlyMap<string, string> => {
  return new Map(
    entries
      .map((entry, i) => ({ entry, i }))
      .sort((a, b) => rank(a.entry[1]) - rank(b.entry[1]) || b.i - a.i)
      .map(({ entry }) => entry),
  );
};

/** The paths the changes say are no longer in the working tree. */
const gonePaths = (changes: readonly ChangedFile[]): ReadonlySet<string> => {
  const untracked = new Set(changes.filter((c) => c.statusLetter === '?').map((c) => c.path));
  // `git add -N` leaves the old path in the index, and status reports no `D` for it.
  const movedAway = changes.flatMap((c) =>
    c.statusLetter === 'R' && c.changeGroup === 'unstaged' && c.origPath !== undefined ? [c.origPath] : [],
  );
  return new Set([
    ...changes.filter((c) => c.statusLetter === 'D' && !untracked.has(c.path)).map((c) => c.path),
    ...movedAway,
  ]);
};

type Listing = { readonly paths: readonly string[]; readonly dirs: readonly string[]; readonly total: number };

/** Whether a file, or a folder (`path` ends with `/`), is still on disk. A cut-short listing cannot rule a folder out. */
export const onDisk = (path: string, tree: Listing, changes: readonly ChangedFile[]): boolean => {
  const gone = gonePaths(changes);
  if (!path.endsWith('/')) return !gone.has(path);
  return (
    tree.total > tree.paths.length ||
    tree.dirs.some((d) => d.startsWith(path)) ||
    [...tree.paths, ...changes.map((c) => c.path)].some((p) => p.startsWith(path) && !gone.has(p))
  );
};

export const explorerFiles = (paths: readonly string[], changes: readonly ChangedFile[]): readonly ExplorerFile[] => {
  const statusLetters = strongest(
    changes.filter((c) => c.statusLetter !== 'D').map((c) => [c.path, c.statusLetter] as const),
  );
  const gone = gonePaths(changes);
  return [...new Set(paths)]
    .filter((path) => !gone.has(path))
    .map((path) => ({ path, statusLetter: statusLetters.get(path) }))
    .sort((a, b) => a.path.localeCompare(b.path));
};

const ancestors = (path: string): readonly string[] =>
  path
    .split('/')
    .slice(0, -1)
    .map((_, i, parts) => parts.slice(0, i + 1).join('/'));

export const folderStatusLetters = (files: readonly ExplorerFile[]): ReadonlyMap<string, string> => {
  return strongest(
    files.flatMap(({ path, statusLetter }) =>
      statusLetter !== undefined ? ancestors(path).map((dir) => [dir, statusLetter] as const) : [],
    ),
  );
};

const PLAIN = /^[\w@%+=:,./~-]+$/;

export const agentRef = (workspacePath: string, path: string): string => {
  const base = workspacePath.replace(/[\\/]+$/, '');
  const rel = base && path.startsWith(`${base}/`) ? path.slice(base.length + 1) : '';
  if (rel) return PLAIN.test(rel) ? `@${rel}` : `@"${rel}"`;
  return PLAIN.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
};
