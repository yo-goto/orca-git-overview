import { type RepoStatus } from '../../protocol/protocol';

import { filterDirs, refineBookmarks } from '../../core/panel/listquery';
import { bookmarkViews } from '../../core/repo/bookmarks';
import { explorerFiles, folderCodes, type ExplorerFile } from '../../core/repo/explorer';
import { subtree, type TreeNode } from '../../core/repo/filetree';

import { h, iconBtn, muted } from '../dom';
import { addEntryBtn, entryMenu } from '../entry-menu';
import { bookmarkBtn, explorerRow } from '../explorer-row';
import { codedDirTitle } from '../file-icons';
import { type DirLook, remoteView, treeNodes, treeCapped } from '../file-list';
import { listTools, noMatch, searchScope } from '../list-tools';
import { setPref } from '../persist';
import { dirSection } from '../section';
import { changedFiles, t, S, render, type FileTree } from '../state';

export const viewBookmarks = (repo: RepoStatus): HTMLElement => {
  const list = S.bookmarks[repo.path] ?? [];
  const toggle = listTools(
    'bookmarks',
    iconBtn({
      icon: 'filter',
      title: t('onlyDirty'),
      onclick: () => {
        setPref('bookmarksChanged', !S.bookmarksChanged);
        render();
      },
      active: S.bookmarksChanged,
    }),
  );
  if (list.length === 0) return muted(t('noBookmarks'));
  return remoteView(S.tree, (tree) => bookmarkList(repo, list, toggle, tree));
};

const bookmarkList = (repo: RepoStatus, list: readonly string[], toggle: HTMLElement, tree: FileTree): HTMLElement => {
  const files = explorerFiles(tree.paths, changedFiles());
  const codes = folderCodes(files);
  const query = S.query.bookmarks;
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => ({
    open: S.bookmarksChanged || !!query.trim(),
    title: codedDirTitle(name, codes.get(path.slice(0, -1))),
    menu: entryMenu(repo, path),
    extra: [addEntryBtn(repo, path)],
  });
  const views = refineBookmarks(
    bookmarkViews(list, { files, dirs: tree.dirs }, S.bookmarksChanged),
    query,
    S.sort.bookmarks,
  );
  const items = views.map((b): Node => {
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
    const node = subtree(b.files, b.path, filterDirs(tree.dirs, query));
    const name = b.path.slice(0, -1);
    const section = dirSection(
      `bm:${repo.path}:${b.path}`,
      codedDirTitle(name, b.code),
      () =>
        h(
          'div',
          { class: 'tree' },
          ...treeNodes(node, searchScope('bookmarks', `${repo.path}:bm`), (f) => [explorerRow(repo, f)], look, b.path),
        ),
      true,
      b.files.length,
      [addEntryBtn(repo, b.path), bookmarkBtn(repo, b.path, 'sum-btn')],
    );
    section.addEventListener('contextmenu', entryMenu(repo, b.path));
    return section;
  });
  const body = items.length || !query.trim() ? h('div', { class: 'list' }, ...items) : noMatch('bookmarks');
  return h('div', { class: 'stack' }, toggle, body, treeCapped(tree));
};
