import { type Tab } from '../shared/prefs';
import { loadsFor } from '../shared/selection';
import { t, S, selectedRepo, render } from './state';
import { h, ICONS, svgIcon, iconBtn } from './dom';
import { runLoads } from './loaders';
import { openRepo } from './repo-list';
import { viewChanges } from './tabs/changes';
import { viewBranches } from './tabs/branches';
import { viewGraph } from './tabs/graph';
import { viewExplorer } from './tabs/explorer';
import { viewBookmarks } from './tabs/bookmarks';

export function viewDetail(): HTMLElement {
  const repo = selectedRepo();
  if (!repo) return h('div', { class: 'muted' }, t('pickRepo'));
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
      iconBtn('external', t('tipOpenWorkspace'), () => void openRepo(repo)),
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
              S.tab = id;
              void orca.storage.set('tab', id);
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
      ? viewChanges(repo)
      : S.tab === 'branches'
        ? viewBranches(repo)
        : S.tab === 'graph'
          ? viewGraph(repo)
          : S.tab === 'bookmarks'
            ? viewBookmarks(repo)
            : viewExplorer(repo),
  );
}
