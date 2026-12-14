import { type RepoStatus } from '../../protocol/protocol';

import { bookmarksWithHits, filterDirs, refineBookmarks, type SortKey } from '../../core/panel/listquery';
import { bookmarkViews } from '../../core/repo/bookmarks';
import { explorerFiles, folderStatusLetters, type ExplorerFile } from '../../core/repo/explorer';
import { subtree, type TreeNode } from '../../core/repo/filetree';

import { contentHint, contentView, pathQuery, searchingContents, type HitRows } from '../content-search';
import { h, iconBtn, muted } from '../dom';
import { addEntryBtn, entryMenu, missingMenu } from '../entry-menu';
import { bookmarkBtn, explorerRow } from '../explorer-row';
import { letteredDirTitle } from '../file-icons';
import { type DirLook, remoteView, treeNodes, treeCapped } from '../file-list';
import { listTools, noMatch, searchScope } from '../list-tools';
import { setPref } from '../persist';
import { folderDisclosure } from '../section';
import { pathStageBtns } from '../stage';
import { repoChanges, t, S, type FileTree } from '../state';

export const viewBookmarks = (repo: RepoStatus): HTMLElement => {
  const list = S.bookmarks[repo.path] ?? [];
  const toggle = listTools(
    'bookmarks',
    iconBtn({
      icon: 'filter',
      title: t('onlyDirty'),
      onclick: () => {
        setPref('bookmarksChanged', !S.bookmarksChanged);
      },
      active: S.bookmarksChanged,
    }),
  );
  if (list.length === 0) return muted(t('noBookmarks'));
  if (searchingContents('bookmarks'))
    return remoteView(S.tree, (tree) =>
      h(
        'div',
        { class: 'stack' },
        toggle,
        contentView('bookmarks', repo, (hits) => bookmarkRows({ ...tabRows(repo), list, tree, hits })),
      ),
    );
  return remoteView(S.tree, (tree) => {
    const query = pathQuery('bookmarks');
    const items = bookmarkRows({ ...tabRows(repo), list, tree, hits: undefined });
    const body = items.childNodes.length || !query.trim() ? items : noMatch('bookmarks');
    return h('div', { class: 'stack' }, toggle, contentHint('bookmarks'), body, treeCapped(tree));
  });
};

type TabRows = Pick<BookmarkList, 'repo' | 'query' | 'sort' | 'scope'>;

/** What the rows of the Bookmarks tab take from its search box and sort order. */
const tabRows = (repo: RepoStatus): TabRows => ({
  repo,
  query: pathQuery('bookmarks'),
  sort: S.sort.bookmarks,
  scope: searchScope('bookmarks', `${repo.path}:bm`),
});

export type BookmarkList = {
  readonly repo: RepoStatus;
  /** The path search of the list; ignored while `hits` applies. */
  readonly query: string;
  readonly sort: SortKey;
  /** Keys the open folders: a filtered list keeps its own. */
  readonly scope: string;
  readonly list: readonly string[];
  readonly tree: FileTree;
  /** The files found by the content search. */
  readonly hits: HitRows | undefined;
};

export const bookmarkRows = ({ repo, list, tree, hits, sort, scope, ...search }: BookmarkList): HTMLElement => {
  const files = explorerFiles(tree.paths, repoChanges(repo.path));
  const statusLetters = folderStatusLetters(files);
  const query = hits ? '' : search.query;
  // Content search shows only the files with hits, so a folder button would reach further than what is listed.
  const folderStageBtns = (path: string): HTMLElement[] =>
    hits ? [] : pathStageBtns(repo, path, { cls: 'sum-btn', query });
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => ({
    open: S.bookmarksChanged || !!query.trim() || hits !== undefined,
    title: letteredDirTitle(name, statusLetters.get(path.slice(0, -1))),
    menu: entryMenu(repo, path),
    extra: [addEntryBtn(repo, path), ...folderStageBtns(path)],
  });
  const all = bookmarkViews(list, { files, dirs: tree.dirs }, S.bookmarksChanged);
  const views = hits ? bookmarksWithHits(all, new Set(hits.paths), sort) : refineBookmarks(all, query, sort);
  const row = (f: ExplorerFile, withDir = false): Node[] => {
    const lines = hits?.below(f);
    const r = explorerRow(repo, f, withDir);
    return lines ? [r, lines] : [r];
  };
  const items = views.flatMap((b): Node[] => {
    if (b.missing)
      return [
        h(
          'div',
          { class: 'row missing', oncontextmenu: missingMenu(repo, b.path) },
          h(
            'div',
            { class: 'title frow' },
            h('span', { class: 'fname' }, b.path),
            h('span', { class: 'muted' }, t('bookmarkMissing')),
            bookmarkBtn(repo, b.path, 'act-btn'),
            ...pathStageBtns(repo, b.path, { cls: 'act-btn' }),
          ),
        ),
      ];
    const [file] = b.files;
    if (!b.dir && file) return row(file, true);
    const node = subtree(b.files, b.path, filterDirs(tree.dirs, query));
    const name = b.path.slice(0, -1);
    const section = folderDisclosure({
      key: `bm:${repo.path}:${b.path}`,
      title: letteredDirTitle(name, b.statusLetter),
      content: () => h('div', { class: 'tree' }, ...treeNodes(node, { scope, row: (f) => row(f), look }, b.path)),
      count: b.files.length,
      extra: [addEntryBtn(repo, b.path), ...folderStageBtns(b.path), bookmarkBtn(repo, b.path, 'sum-btn')],
    });
    section.addEventListener('contextmenu', entryMenu(repo, b.path));
    return [section];
  });
  return h('div', { class: 'list' }, ...items);
};
