import { allFiles, buildTree, childDirs, type TreeNode } from '../core/repo/filetree';
import { rowDir } from '../core/panel/present';
import { type Remote } from '../core/remote';
import { assertNever } from './never';
import { type FileEntry } from '../protocol/protocol';
import { t, S, render, type FileTree } from './state';
import { type Child, h, muted, viewToggle } from './dom';
import { setPref } from './persist';
import { dirSection } from './section';
import { stCls, rowIcon, dirTitle, statusCode } from './file-icons';

export type DirLook = {
  open: boolean;
  title: Child;
  count?: number;
  extra?: Child[];
  head?: Node | undefined;
  menu?: (e: MouseEvent) => void;
};

const plainDir = <T>(n: TreeNode<T>, name: string): DirLook => ({
  open: true,
  title: name,
  count: allFiles(n).length,
});

/** Cartelle richiudibili (catene di cartelle con un solo figlio fuse: `src/a/b`), poi i file. */
export const treeNodes = <T extends { path: string }>(
  node: TreeNode<T>,
  scope: string,
  row: (f: T, tree: boolean) => Node[],
  look: (n: TreeNode<T>, name: string, path: string) => DirLook = plainDir,
  prefix = '',
): Node[] => {
  const out: Node[] = [];
  for (const { name, node: cur } of childDirs(node)) {
    const path = `${prefix}${name}/`;
    const { open, title, count, extra, head, menu } = look(cur, name, path);
    const d = dirSection(
      `t:${scope}:${path}`,
      title,
      () => h('div', { class: 'tree' }, head, ...treeNodes(cur, scope, row, look, path)),
      open,
      count,
      extra,
    );
    if (menu) d.addEventListener('contextmenu', menu);
    out.push(d);
  }
  out.push(...node.files.flatMap((f) => row(f, true)));
  return out;
};

/** Riga di un file: icona colorata per stato, nome, cartella (solo in lista piatta), lettera di stato a destra. */
const fileRow = (
  f: FileEntry,
  tree: boolean,
  selected: boolean,
  onclick: () => void,
  actions: Child[] = [],
): HTMLElement => {
  const i = f.path.lastIndexOf('/');
  const desc = rowDir(f.path, tree, f.origPath);
  return h(
    'div',
    { class: 'item' + (selected ? ' cur' : ''), onclick },
    h(
      'div',
      { class: 'title frow' },
      rowIcon(f.path, stCls(f.code)),
      h('span', { class: S.fileIcons ? `fname ${stCls(f.code)}` : 'fname' }, f.path.slice(i + 1)),
      ...actions,
      statusCode(f.code),
    ),
    desc && h('div', { class: 'desc' }, desc),
  );
};

/** Elenco di file in lista piatta o ad albero, secondo `S.fileView`. */
export const fileList = <T extends FileEntry>(
  files: readonly T[],
  scope: string,
  isSelected: (f: T) => boolean,
  onSelect: (f: T) => void,
  actions?: (f: T) => Child[],
  below?: (f: T) => Node | undefined,
  dirActions?: (files: readonly T[], path: string) => Child[],
  dirBelow?: (files: readonly T[], path: string) => Node | undefined,
): HTMLElement => {
  const row = (f: T, tree: boolean): Node[] => {
    const r = fileRow(f, tree, isSelected(f), () => onSelect(f), actions?.(f));
    const b = below?.(f);
    return b ? [r, b] : [r];
  };
  const look = (n: TreeNode<T>, name: string, path: string): DirLook => {
    const all = allFiles(n);
    const extra = dirActions?.(all, path);
    const head = dirBelow?.(all, path);
    return {
      open: true,
      title: dirTitle(name, name),
      count: all.length,
      ...(extra ? { extra } : {}),
      ...(head ? { head } : {}),
    };
  };
  return h(
    'div',
    { class: 'list' },
    ...(S.fileView === 'tree' ? treeNodes(buildTree(files), scope, row, look) : files.flatMap((f) => row(f, false))),
  );
};

const setFileView = (v: 'flat' | 'tree'): void => {
  setPref('fileView', v);
  render();
};

export const fileViewToggle = (): HTMLElement => {
  return h('span', { class: 'row' }, ...viewToggle(S.fileView, [t('tipFlat'), t('tipTree')], setFileView));
};

export const remoteView = <T, R extends Node | Node[]>(r: Remote<T>, ready: (value: T) => R): R | HTMLElement => {
  switch (r.type) {
    case 'loading':
      return muted(t('loading'));
    case 'failed':
      return h('div', { class: 'note err' }, r.message);
    case 'ready':
      return ready(r.value);
    default:
      return assertNever(r);
  }
};

export const treeCapped = (tree: FileTree): Child =>
  tree.total > tree.paths.length && muted(t('treeCapped', { n: tree.paths.length, total: tree.total }));
