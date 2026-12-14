import { groupBy } from '../group';

export type TreeNode<T> = {
  readonly name: string;
  readonly dirs: ReadonlyMap<string, TreeNode<T>>;
  readonly files: readonly T[];
};

type Entry<T> = {
  readonly parts: readonly string[];
  readonly file: T | undefined;
};

const grow = <T>(name: string, entries: readonly Entry<T>[]): TreeNode<T> => {
  const groups = groupBy(
    entries.filter((e) => e.parts.length > 0),
    (e) => e.parts[0] ?? '',
  );
  return {
    name,
    files: entries.flatMap((e) => (e.parts.length === 0 && e.file !== undefined ? [e.file] : [])),
    dirs: new Map(
      [...groups].map(([part, list]) => [
        part,
        grow(
          part,
          list.map((e) => ({ parts: e.parts.slice(1), file: e.file })),
        ),
      ]),
    ),
  };
};

export const buildTree = <T extends { readonly path: string }>(
  files: readonly T[],
  dirs: readonly string[] = [],
): TreeNode<T> => {
  return grow('', [
    ...dirs.map((d) => ({ parts: d.split('/').filter(Boolean), file: undefined })),
    ...files.map((f) => ({ parts: f.path.split('/').slice(0, -1), file: f })),
  ]);
};

export const emptyDirs = (untracked: readonly string[], paths: readonly string[]): readonly string[] =>
  untracked.filter((d) => d.endsWith('/') && !paths.some((p) => p.startsWith(d)));

export const allFiles = <T>(n: TreeNode<T>): readonly T[] => [...n.files, ...[...n.dirs.values()].flatMap(allFiles)];

const collapse = <T>(name: string, node: TreeNode<T>): { readonly name: string; readonly node: TreeNode<T> } => {
  const [only] = node.dirs.values();
  return node.files.length === 0 && node.dirs.size === 1 && only
    ? collapse(`${name}/${only.name}`, only)
    : { name, node };
};

export const childDirs = <T>(node: TreeNode<T>): readonly { readonly name: string; readonly node: TreeNode<T> }[] => {
  return [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name)).map((d) => collapse(d.name, d));
};

export const subtree = <T extends { readonly path: string }>(
  files: readonly T[],
  dir: string,
  dirs: readonly string[] = [],
): TreeNode<T> => {
  return dir
    .slice(0, -1)
    .split('/')
    .reduce<TreeNode<T>>(
      (node, part) => node.dirs.get(part) ?? { name: part, dirs: new Map(), files: [] },
      buildTree(files, dirs),
    );
};
