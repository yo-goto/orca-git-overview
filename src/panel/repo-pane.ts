import { type RepoStatus } from '../protocol/protocol';

import { type OpenCommit } from '../core/graph/state';
import { type PaneSize } from '../core/panel/panes';
import { moveTab, tabDropSide, type Tab } from '../core/panel/prefs';
import { loadsFor } from '../core/panel/selection';
import { isReadable } from '../core/repo/summary';

import { openRepo } from './actions';
import { h, svgIcon, iconBtn, type ICONS } from './dom';
import { refreshRepoManually, runLoads } from './loaders';
import { viewPane } from './pane';
import { setPref, setTabOrder } from './persist';
import { t, S, dispatch, renderNow, type GraphView } from './state';
import { viewBookmarks } from './tabs/bookmarks';
import { viewBranches } from './tabs/branches';
import { viewChanges } from './tabs/changes';
import { viewCommitDetail } from './tabs/commit-detail';
import { viewExplorer } from './tabs/explorer';
import { viewGraph } from './tabs/graph';
import { prLead, viewPr } from './tabs/pr';
import { hideTip } from './tooltip';

const unreadable = (error: string): HTMLElement =>
  h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: error.split('\n')[0] ?? '' }));

const TAB_DRAG_TYPE = 'application/x-repo-deck-tab';

const clearTabDragPreview = (): void => {
  for (const el of document.querySelectorAll('.tab-drag-preview')) el.remove();
};

const clearTabDropMarker = (): void => {
  for (const el of document.querySelectorAll<HTMLElement>('.tab[data-drop-side]')) delete el.dataset.dropSide;
};

const endTabDrag = (): void => {
  clearTabDragPreview();
  clearTabDropMarker();
  for (const el of document.querySelectorAll<HTMLElement>('.tab[data-dragging]')) delete el.dataset.dragging;
};

const showTabDropMarker = (ev: DragEvent, target: Tab): void => {
  clearTabDropMarker();
  if (!(ev.currentTarget instanceof HTMLElement)) return;
  const source = ev.currentTarget.closest('.tabs')?.querySelector<HTMLElement>('.tab[data-dragging]')?.dataset.tab;
  const tab = S.tabOrder.find((id) => id === source);
  if (tab === undefined) return;
  const side = tabDropSide(S.tabOrder, tab, target);
  if (side !== undefined) ev.currentTarget.dataset.dropSide = side;
};

const showTabDragPreview = (ev: DragEvent, label: string, icon: keyof typeof ICONS): void => {
  if (!ev.dataTransfer || !(ev.currentTarget instanceof HTMLElement)) return;
  clearTabDragPreview();
  hideTip();
  const preview = h('div', { class: 'tab-drag-preview', 'aria-hidden': 'true' }, svgIcon(icon, 'tico'), label);
  const rect = ev.currentTarget.getBoundingClientRect();
  preview.style.left = `${rect.left}px`;
  preview.style.top = `${rect.top}px`;
  document.body.append(preview);
  ev.dataTransfer.setDragImage(preview, 16, preview.offsetHeight / 2);
  // Chromium captures the drag image after dragstart returns, before the next frame.
  requestAnimationFrame(() => preview.remove());
};

const reorderTab = (tab: Tab, target: Tab): void => {
  const order = moveTab(S.tabOrder, tab, target);
  if (order === S.tabOrder) return;
  setTabOrder(order);
  renderNow();
  document.querySelector<HTMLButtonElement>(`.tab[data-tab="${tab}"]`)?.focus();
};

const viewTabs = (repo: RepoStatus): HTMLElement => {
  const tabs: Readonly<Record<Tab, readonly [string, keyof typeof ICONS]>> = {
    explorer: [t('tabExplorer'), 'folder'],
    bookmarks: [t('tabBookmarks'), 'star'],
    changes: [t('tabChanges'), 'diff'],
    branches: [t('tabBranches'), 'branch'],
    graph: [t('tabGraph'), 'gitGraph'],
    pr: [t('tabPr'), 'pullRequest'],
  };
  return h(
    'div',
    { class: 'tabs' },
    ...S.tabOrder.map((id) => {
      const [label, icon] = tabs[id];
      return h(
        'button',
        {
          class: 'tab' + (S.tab === id ? ' on' : ''),
          title: t('tipReorderTab', { tab: label }),
          'data-tab': id,
          draggable: 'true',
          ondragstart: (ev: DragEvent) => {
            if (!ev.dataTransfer) return;
            endTabDrag();
            if (ev.currentTarget instanceof HTMLElement) ev.currentTarget.dataset.dragging = 'true';
            ev.dataTransfer.setData(TAB_DRAG_TYPE, id);
            ev.dataTransfer.effectAllowed = 'move';
            showTabDragPreview(ev, label, icon);
          },
          ondragend: endTabDrag,
          ondragleave: (ev: DragEvent) => {
            if (!(ev.currentTarget instanceof HTMLElement)) return;
            if (ev.relatedTarget instanceof Node && ev.currentTarget.contains(ev.relatedTarget)) return;
            delete ev.currentTarget.dataset.dropSide;
          },
          ondragover: (ev: DragEvent) => {
            if (ev.dataTransfer?.types.includes(TAB_DRAG_TYPE) !== true) {
              clearTabDropMarker();
              return;
            }
            ev.preventDefault();
            ev.dataTransfer.dropEffect = 'move';
            showTabDropMarker(ev, id);
          },
          ondrop: (ev: DragEvent) => {
            const source = ev.dataTransfer?.getData(TAB_DRAG_TYPE);
            const tab = S.tabOrder.find((value) => value === source);
            if (tab === undefined) return;
            ev.preventDefault();
            endTabDrag();
            reorderTab(tab, id);
          },
          onkeydown: (ev: KeyboardEvent) => {
            if (!ev.altKey || ev.ctrlKey || ev.metaKey || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
            ev.preventDefault();
            const target = S.tabOrder[S.tabOrder.indexOf(id) + (ev.key === 'ArrowLeft' ? -1 : 1)];
            if (target !== undefined) reorderTab(id, target);
          },
          'aria-label': label,
          onclick: () => {
            setPref('tab', id);
            runLoads(repo.path, loadsFor('tab', id, !!S.graph));
          },
        },
        svgIcon(icon, 'tico'),
        h('span', { class: 'tlabel' }, label),
      );
    }),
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
    case 'pr':
      return viewPr();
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
    actions:
      size.type === 'collapsed'
        ? []
        : [
            iconBtn({
              icon: 'refresh',
              title: t('tipRefreshRepo'),
              onclick: () => void refreshRepoManually(repo.path),
            }),
            iconBtn({ icon: 'external', title: t('tipOpenWorkspace'), onclick: () => void openRepo(repo) }),
          ],
    lead: () => [viewTabs(repo), ...(S.tab === 'pr' ? prLead() : [])],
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
        },
      }),
    ],
    body: () => viewCommitDetail(repo, graph, open),
    scrollKey: `commit:${repo.path}:${open.hash}`,
  });
