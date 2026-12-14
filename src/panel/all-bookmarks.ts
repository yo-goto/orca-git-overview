import { type RepoStatus } from '../protocol/protocol';

import { bookmarkedRepos } from '../core/repo/bookmarks';

import { h, iconBtn, muted, rowBtn } from './dom';
import { remoteView, treeCapped } from './file-list';
import { openFromAllBookmarks } from './loaders';
import { setPref } from './persist';
import { folderDisclosure } from './section';
import { t, S, dispatch, dispatchQuietly, activeRepos } from './state';
import { bookmarkRows } from './tabs/bookmarks';

const setQuery = (e: Event): void => {
  if (!(e.target instanceof HTMLInputElement)) return;
  const change = { type: 'allBookmarksQuery', text: e.target.value } as const;
  // Redrawing during a Japanese conversion would end it.
  if ('isComposing' in e && e.isComposing === true) dispatchQuietly(change);
  else dispatch(change);
};

const tools = (): HTMLElement =>
  h(
    'div',
    { class: 'hstack list-tools' },
    h('input', {
      id: 'q-all-bookmarks',
      class: 'search',
      type: 'search',
      value: S.allBookmarksQuery,
      placeholder: t('searchFiles'),
      'aria-label': t('searchFiles'),
      oninput: setQuery,
      oncompositionend: setQuery,
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !S.allBookmarksQuery) return;
        e.stopPropagation();
        dispatch({ type: 'allBookmarksQuery', text: '' });
      },
    }),
    iconBtn({
      icon: 'filter',
      title: t('onlyDirty'),
      onclick: () => {
        setPref('bookmarksChanged', !S.bookmarksChanged);
      },
      active: S.bookmarksChanged,
    }),
  );

const openChanges = (repo: RepoStatus): void => {
  setPref('tab', 'changes');
  dispatch({ type: 'query', tab: 'changes', text: '' });
  openFromAllBookmarks(repo.path);
};

/** The bookmarks of one repo, or nothing when the filters leave none of them. */
const repoBookmarks = (repo: RepoStatus): HTMLElement[] => {
  const list = S.bookmarks[repo.path] ?? [];
  const query = S.allBookmarksQuery;
  const read = S.repoContents[repo.path]?.contents ?? { type: 'loading' };
  const body = remoteView(read, ({ tree }) => {
    const scope = `${repo.path}:bm${query.trim() ? '?' : ''}`;
    return bookmarkRows({ repo, list, tree, hits: undefined, query, sort: 'path', scope });
  });
  if (read.type === 'ready' && body.childNodes.length === 0) return [];
  return [
    folderDisclosure({
      key: `all:${repo.path}`,
      title: repo.name,
      content: h('div', { class: 'tree' }, body, read.type === 'ready' && treeCapped(read.value.tree)),
      count: list.length,
      extra: [rowBtn({ icon: 'diff', title: t('tipRepoChanges'), onclick: () => openChanges(repo) }, 'sum-btn')],
    }),
  ];
};

const emptyText = (): HTMLElement => {
  const query = S.allBookmarksQuery.trim();
  return muted(query ? t('noMatch', { q: query }) : t('noChangedBookmarks'));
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
    ),
    h('div', { class: 'all-bookmarks-body', 'data-scroll': 'all-bookmarks' }, body()),
  );
};
