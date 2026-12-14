import { type RepoStatus } from '../protocol/protocol';

import { type OpenCommit } from '../core/graph/state';
import { type PaneSize } from '../core/panel/panes';
import { type Tab } from '../core/panel/prefs';
import { loadsFor } from '../core/panel/selection';
import { isReadable } from '../core/repo/summary';

import { openRepo } from './actions';
import { h, svgIcon, iconBtn, type ICONS } from './dom';
import { runLoads } from './loaders';
import { viewPane } from './pane';
import { setPref } from './persist';
import { t, S, dispatch, render, type GraphView } from './state';
import { viewBookmarks } from './tabs/bookmarks';
import { viewBranches } from './tabs/branches';
import { viewChanges } from './tabs/changes';
import { viewCommitDetail } from './tabs/commit-detail';
import { viewExplorer } from './tabs/explorer';
import { viewGraph } from './tabs/graph';

const unreadable = (error: string): HTMLElement =>
  h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: error.split('\n')[0] ?? '' }));

const viewTabs = (repo: RepoStatus): HTMLElement => {
  const tabs: [Tab, string, keyof typeof ICONS][] = [
    ['explorer', t('tabExplorer'), 'folder'],
    ['bookmarks', t('tabBookmarks'), 'star'],
    ['changes', t('tabChanges'), 'diff'],
    ['branches', t('tabBranches'), 'branch'],
    ['graph', t('tabGraph'), 'history'],
  ];
  return h(
    'div',
    { class: 'tabs' },
    ...tabs.map(([id, label, icon]) =>
      h(
        'button',
        {
          class: 'tab' + (S.tab === id ? ' on' : ''),
          title: label,
          'aria-label': label,
          onclick: () => {
            setPref('tab', id);
            runLoads(repo.path, loadsFor('tab', id, !!S.graph));
            render();
          },
        },
        svgIcon(icon, 'tico'),
        h('span', { class: 'tlabel' }, label),
      ),
    ),
  );
};

const viewTab = (repo: RepoStatus): HTMLElement => {
  switch (S.tab) {
    case 'changes':
      return isReadable(repo) ? viewChanges(repo) : unreadable(repo.error);
    case 'graph':
      return isReadable(repo) ? viewGraph(repo) : unreadable(repo.error);
    case 'branches':
      return viewBranches(repo);
    case 'bookmarks':
      return viewBookmarks(repo);
    case 'explorer':
      return viewExplorer(repo);
  }
};

export const viewRepoPane = (repo: RepoStatus, size: PaneSize): HTMLElement =>
  viewPane({
    id: 'repo',
    size,
    title: h(
      'span',
      { class: 'pane-context-title' },
      h('span', { class: 'pane-label' }, `${t('paneDetails')}: `),
      h('span', { class: 'pane-path', title: repo.path }, h('bdi', { dir: 'ltr' }, repo.name)),
    ),
    actions: [iconBtn({ icon: 'external', title: t('tipOpenWorkspace'), onclick: () => void openRepo(repo) })],
    lead: () => [viewTabs(repo)],
    body: () => viewTab(repo),
    scrollKey: `repo:${repo.path}:${S.tab}`,
  });

type SelectedCommit = { readonly repo: RepoStatus; readonly graph: GraphView; readonly open: OpenCommit };

export const viewCommitPane = ({ repo, graph, open }: SelectedCommit, size: PaneSize): HTMLElement =>
  viewPane({
    id: 'commit',
    size,
    title: h(
      'span',
      { class: 'pane-context-title' },
      h('span', { class: 'pane-label' }, `${t('paneCommit')}: `),
      h('span', { class: 'pane-hash mono', title: open.hash }, open.hash.slice(0, 10)),
    ),
    actions: [
      iconBtn({
        icon: 'close',
        title: t('tipCloseCommitPane'),
        onclick: () => {
          dispatch({ type: 'commitClose' });
          render();
        },
      }),
    ],
    body: () => viewCommitDetail(repo, graph, open),
    scrollKey: `commit:${repo.path}:${open.hash}`,
  });
