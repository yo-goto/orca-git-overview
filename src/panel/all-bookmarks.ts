import { type RepoStatus } from '../protocol/protocol';

import { bookmarkedRepos } from '../core/repo/bookmarks';

import { enterHint, hitRows, type HitRows } from './content-search';
import { h, iconBtn, muted, rowBtn } from './dom';
import { remoteView, treeCapped } from './file-list';
import { searchTools } from './list-tools';
import { openFromAllBookmarks, searchAllBookmarks } from './loaders';
import { setPref } from './persist';
import { folderDisclosure } from './section';
import { t, S, dispatch, dispatchQuietly, activeRepos, type FileTree } from './state';
import { bookmarkRows } from './tabs/bookmarks';

const tools = (): HTMLElement => {
  const on = S.allBookmarksSearchMode === 'content';
  return searchTools(
    {
      id: 'q-all-bookmarks',
      query: S.allBookmarksQuery,
      onQuery: (text, composing) => {
        const change = { type: 'allBookmarksQuery', text } as const;
        if (composing) dispatchQuietly(change);
        else dispatch(change);
      },
      sort: S.sort.bookmarks,
      onSort: (key) => {
        setPref('sort', { ...S.sort, bookmarks: key });
      },
      contents: {
        on,
        toggle: () => dispatch({ type: 'allBookmarksSearchMode', mode: on ? 'path' : 'content' }),
        search: () => void searchAllBookmarks(),
      },
    },
    iconBtn({
      icon: 'filter',
      title: t('onlyDirty'),
      onclick: () => {
        setPref('bookmarksChanged', !S.bookmarksChanged);
      },
      active: S.bookmarksChanged,
    }),
  );
};

const openChanges = (repo: RepoStatus): void => {
  setPref('tab', 'changes');
  dispatch({ type: 'query', tab: 'changes', text: '' });
  openFromAllBookmarks(repo.path);
};

const searching = (): boolean => Object.keys(S.repoGreps).length > 0;

/** The path search of the box: none while it searches the contents. */
const pathQuery = (): string => (S.allBookmarksSearchMode === 'content' ? '' : S.allBookmarksQuery);

type RepoRows = { readonly repo: RepoStatus; readonly tree: FileTree; readonly hits: HitRows | undefined };

const rowsOf = ({ repo, tree, hits }: RepoRows): HTMLElement => {
  const list = S.bookmarks[repo.path] ?? [];
  const query = pathQuery();
  const scope = `${repo.path}:bm${query.trim() || hits ? '?' : ''}`;
  return bookmarkRows({ repo, list, tree, hits, query, sort: S.sort.bookmarks, scope });
};

/** The content of one heading, or `undefined` when the filters leave nothing of the repo. */
const repoBody = (repo: RepoStatus): HTMLElement | undefined => {
  const read = S.repoContents[repo.path]?.contents ?? { type: 'loading' };
  if (read.type !== 'ready') return remoteView(read, () => h('div'));
  const { tree } = read.value;
  const filtered = (hits: HitRows | undefined): HTMLElement | undefined => {
    const rows = rowsOf({ repo, tree, hits });
    return rows.childNodes.length === 0 ? undefined : h('div', { class: 'stack' }, rows, treeCapped(tree));
  };
  if (!searching()) return filtered(undefined);
  const grep = S.repoGreps[repo.path];
  if (!grep) return undefined;
  if (grep.result.type !== 'ready') return remoteView(grep.result, () => h('div'));
  const { value } = grep.result;
  const body = filtered(hitRows(repo, grep.query, value));
  if (body && value.truncated) body.append(muted(t('grepCapped')));
  return body;
};

const repoBookmarks = (repo: RepoStatus): HTMLElement[] => {
  const body = repoBody(repo);
  if (!body) return [];
  // A filtered list keeps its own folds: a closed heading must not hide what was searched for.
  const filtered = searching() || pathQuery().trim() !== '';
  return [
    folderDisclosure({
      key: `all:${repo.path}${filtered ? '?' : ''}`,
      title: repo.name,
      content: h('div', { class: 'tree' }, body),
      count: S.bookmarks[repo.path]?.length,
      extra: [rowBtn({ icon: 'diff', title: t('tipRepoChanges'), onclick: () => openChanges(repo) }, 'sum-btn')],
    }),
  ];
};

const emptyText = (): HTMLElement => {
  const query = S.allBookmarksQuery.trim();
  if (searching()) return muted(t('grepNoMatch', { q: Object.values(S.repoGreps)[0]?.query ?? query }));
  return muted(pathQuery().trim() ? t('noMatch', { q: query }) : t('noChangedBookmarks'));
};

export const viewAllBookmarks = (): HTMLElement => {
  const repos = bookmarkedRepos(activeRepos(), S.hidden, S.bookmarks);
  const count = repos.reduce((n, r) => n + (S.bookmarks[r.path]?.length ?? 0), 0);
  const rows = repos.flatMap(repoBookmarks);
  const body = (): HTMLElement => {
    if (repos.length === 0) return muted(t('noBookmarks'));
    return rows.length ? h('div', { class: 'list' }, ...rows) : emptyText();
  };
  return h(
    'div',
    { class: 'all-bookmarks' },
    h(
      'div',
      { class: 'all-bookmarks-lead' },
      h(
        'div',
        { class: 'hstack' },
        h('span', { class: 'pane-title' }, t('tabBookmarks')),
        h('span', { class: 'cnt' }, String(count)),
      ),
      repos.length > 0 && tools(),
      S.allBookmarksSearchMode === 'content' && enterHint(S.allBookmarksQuery, Object.values(S.repoGreps)[0]?.query),
    ),
    h('div', { class: 'all-bookmarks-body', 'data-scroll': 'all-bookmarks' }, body()),
  );
};
