import { bookmarksPlaceholder, bookmarkViews } from '../../shared/bookmarks';
import { explorerFiles, folderCodes, type ExplorerFile } from '../../shared/explorer';
import { subtree, type TreeNode } from '../../shared/filetree';
import { type RepoStatus } from '../../src/protocol';
import { t, S, render } from '../state';
import { h, iconBtn } from '../dom';
import { dirSection } from '../section';
import { stCls, dirTitle } from '../file-icons';
import { type DirLook, treeNodes } from '../file-list';
import { bookmarkBtn, explorerRow } from '../explorer-row';

export function viewBookmarks(repo: RepoStatus): HTMLElement {
  const list = S.bookmarks[repo.path] ?? [];
  const toggle = h(
    'div',
    { class: 'row end' },
    iconBtn(
      'filter',
      t('onlyDirty'),
      () => {
        S.bookmarksChanged = !S.bookmarksChanged;
        void orca.storage.set('bookmarksChanged', S.bookmarksChanged);
        render();
      },
      S.bookmarksChanged,
    ),
  );
  const placeholder = bookmarksPlaceholder(list.length, !!S.tree);
  if (placeholder || !S.tree) return h('div', { class: 'muted' }, t(placeholder ?? 'loading'));
  const files = explorerFiles(S.tree.paths, S.files);
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    const code = codes.get(path.slice(0, -1));
    return { open: S.bookmarksChanged, title: dirTitle(name, code ? h('span', { class: stCls(code) }, name) : name) };
  };
  const items = bookmarkViews(list, files, S.bookmarksChanged).map((b): Node => {
    if (b.missing)
      return h(
        'div',
        { class: 'item missing' },
        h(
          'div',
          { class: 'title frow' },
          h('span', { class: 'fname' }, b.path),
          h('span', { class: 'muted' }, t('bookmarkMissing')),
          bookmarkBtn(repo, b.path, 'act-btn'),
        ),
      );
    if (!b.dir) return explorerRow(repo, b.files[0], true);
    const node = subtree(b.files, b.path);
    const name = b.path.slice(0, -1);
    return dirSection(
      `bm:${repo.path}:${b.path}`,
      dirTitle(name, b.code ? h('span', { class: stCls(b.code) }, name) : name),
      () =>
        h('div', { class: 'tree' }, ...treeNodes(node, `${repo.path}:bm`, (f) => [explorerRow(repo, f)], look, b.path)),
      true,
      b.files.length,
      [bookmarkBtn(repo, b.path, 'sum-btn')],
    );
  });
  return h(
    'div',
    { class: 'stack' },
    toggle,
    h('div', { class: 'list' }, ...items),
    S.tree.total > S.tree.paths.length &&
      h('div', { class: 'muted' }, t('treeCapped', { n: S.tree.paths.length, total: S.tree.total })),
  );
}
