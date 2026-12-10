export interface TreeNode<T> {
  name: string;
  dirs: Map<string, TreeNode<T>>;
  files: T[];
}

export function buildTree<T extends { path: string }>(files: T[]): TreeNode<T> {
  const root: TreeNode<T> = { name: '', dirs: new Map(), files: [] };
  for (const f of files) {
    let node = root;
    for (const part of f.path.split('/').slice(0, -1)) {
      const next: TreeNode<T> = node.dirs.get(part) ?? { name: part, dirs: new Map(), files: [] };
      node.dirs.set(part, next);
      node = next;
    }
    node.files.push(f);
  }
  return root;
}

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

export function subtree<T extends { path: string }>(files: T[], dir: string): TreeNode<T> {
  let node = buildTree(files);
  for (const part of dir.slice(0, -1).split('/'))
    node = node.dirs.get(part) ?? { name: part, dirs: new Map(), files: [] };
  return node;
}
