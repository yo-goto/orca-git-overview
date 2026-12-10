import { bookmarkViews } from '../../shared/bookmarks';
import { explorerFiles, folderCodes, type ExplorerFile } from '../../shared/explorer';
import { subtree, type TreeNode } from '../../shared/filetree';
import { type RepoStatus } from '../../src/protocol';
import { changedFiles, t, S, render, type FileTree } from '../state';
import { h, iconBtn, muted } from '../dom';
import { setPref } from '../persist';
import { dirSection } from '../section';
import { codedDirTitle } from '../file-icons';
import { type DirLook, remoteView, treeNodes, treeCapped } from '../file-list';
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
        setPref('bookmarksChanged', !S.bookmarksChanged);
        render();
      },
      S.bookmarksChanged,
    ),
  );
  if (list.length === 0) return muted(t('noBookmarks'));
  return remoteView(S.tree, (tree) => bookmarkList(repo, list, toggle, tree));
}

function bookmarkList(repo: RepoStatus, list: string[], toggle: HTMLElement, tree: FileTree): HTMLElement {
  const files = explorerFiles(tree.paths, changedFiles());
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => ({
    open: S.bookmarksChanged,
    title: codedDirTitle(name, codes.get(path.slice(0, -1))),
  });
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
    const [file] = b.files;
    if (!b.dir && file) return explorerRow(repo, file, true);
    const node = subtree(b.files, b.path);
    const name = b.path.slice(0, -1);
    return dirSection(
      `bm:${repo.path}:${b.path}`,
      codedDirTitle(name, b.code),
      () =>
        h('div', { class: 'tree' }, ...treeNodes(node, `${repo.path}:bm`, (f) => [explorerRow(repo, f)], look, b.path)),
      true,
      b.files.length,
      [bookmarkBtn(repo, b.path, 'sum-btn')],
    );
  });
  return h('div', { class: 'stack' }, toggle, h('div', { class: 'list' }, ...items), treeCapped(tree));
}
