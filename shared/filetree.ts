export interface TreeNode<T> {
  name: string;
  dirs: Map<string, TreeNode<T>>;
  files: T[];
}

export function buildTree<T extends { path: string }>(files: T[], dirs: string[] = []): TreeNode<T> {
  const root: TreeNode<T> = { name: '', dirs: new Map(), files: [] };
  const walk = (parts: string[]): TreeNode<T> => {
    let node = root;
    for (const part of parts) {
      const next: TreeNode<T> = node.dirs.get(part) ?? { name: part, dirs: new Map(), files: [] };
      node.dirs.set(part, next);
      node = next;
    }
    return node;
  };
  for (const d of dirs) walk(d.split('/').filter(Boolean));
  for (const f of files) walk(f.path.split('/').slice(0, -1)).files.push(f);
  return root;
}

export const emptyDirs = (untracked: string[], paths: string[]): string[] =>
  untracked.filter((d) => d.endsWith('/') && !paths.some((p) => p.startsWith(d)));

export const allFiles = <T>(n: TreeNode<T>): T[] => [...n.files, ...[...n.dirs.values()].flatMap(allFiles)];

export function childDirs<T>(node: TreeNode<T>): { name: string; node: TreeNode<T> }[] {
  return [...node.dirs.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((d) => {
      let cur = d;
      let name = d.name;
      while (cur.files.length === 0 && cur.dirs.size === 1) {
        cur = [...cur.dirs.values()][0] ?? cur;
        name += '/' + cur.name;
      }
      return { name, node: cur };
    });
}

export function subtree<T extends { path: string }>(files: T[], dir: string, dirs: string[] = []): TreeNode<T> {
  let node = buildTree(files, dirs);
  for (const part of dir.slice(0, -1).split('/'))
    node = node.dirs.get(part) ?? { name: part, dirs: new Map(), files: [] };
  return node;
}
