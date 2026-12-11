import { type Tab } from '../core/panel/prefs';
import { loadsFor } from '../core/panel/selection';
import { isReadable } from '../core/repo/summary';

import { openRepo } from './actions';
import { h, svgIcon, iconBtn, muted, type ICONS } from './dom';
import { runLoads } from './loaders';
import { setPref } from './persist';
import { t, S, selectedRepo, render } from './state';
import { viewBookmarks } from './tabs/bookmarks';
import { viewBranches } from './tabs/branches';
import { viewChanges } from './tabs/changes';
import { viewExplorer } from './tabs/explorer';
import { viewGraph } from './tabs/graph';

const unreadable = (error: string): HTMLElement =>
  h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: error.split('\n')[0] ?? '' }));

export const viewDetail = (): HTMLElement => {
  const repo = selectedRepo();
  if (!repo) return muted(t('pickRepo'));
  const tabs: [Tab, string, keyof typeof ICONS][] = [
    ['explorer', t('tabExplorer'), 'folder'],
    ['bookmarks', t('tabBookmarks'), 'star'],
    ['changes', t('tabChanges'), 'diff'],
    ['branches', t('tabBranches'), 'branch'],
    ['graph', t('tabGraph'), 'history'],
  ];
  return h(
    'div',
    { class: 'stack' + (S.tab === 'graph' ? ' dfill' : '') },
    h(
      'div',
      { class: 'row between' },
      h('b', {}, repo.name),
      iconBtn({ icon: 'external', title: t('tipOpenWorkspace'), onclick: () => void openRepo(repo) }),
    ),
    h(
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
    ),
    S.tab === 'changes'
      ? isReadable(repo)
        ? viewChanges(repo)
        : unreadable(repo.error)
      : S.tab === 'branches'
        ? viewBranches(repo)
        : S.tab === 'graph'
          ? isReadable(repo)
            ? viewGraph(repo)
            : unreadable(repo.error)
          : S.tab === 'bookmarks'
            ? viewBookmarks(repo)
            : viewExplorer(repo),
  );
};
