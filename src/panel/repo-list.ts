import { type RepoStatus, type SkippedRepo } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { PANE_KEYS, type PaneSize } from '../core/panel/panes';
import { repoRowView, type RepoRowLead, type RepoRowStatusLine } from '../core/panel/repo-row';
import {
  reposPaneView,
  type FolderGroupView,
  type RepoNodeView,
  type ReposActions,
  type ReposBody,
} from '../core/panel/repos-pane';

import { noticeError } from './actions';
import { type Child, type IconButton, h, iconBtn, muted, rowBtn, pill, statusClass, viewToggle } from './dom';
import { searchBox } from './list-tools';
import { refresh, select } from './loaders';
import { viewPane } from './pane';
import { saveView, setPref } from './persist';
import { call } from './rpc';
import { folderDisclosure } from './section';
import { t, S, dispatch, dispatchQuietly, renderNow } from './state';
import { repoTrustButton } from './trust-menu';

export const SKIP_KEYS: Record<SkippedRepo['reason'], Key> = {
  'trust-revoked': 'skipTrustRevoked',
  'outside-trusted': 'skipOutsideTrusted',
  'bad-git': 'skipBadGit',
  'gitdir-outside': 'skipGitdirOutside',
  'risky-config': 'skipRiskyConfig',
  'config-error': 'skipConfigError',
};

const setHidden = (paths: readonly string[], hide: boolean): void => {
  const before = S.selected;
  dispatch({ type: 'hide', paths, hide });
  void orca.storage.set('hidden', [...S.hidden]);
  if (S.selected !== before) saveView();
};

const hideBtn = (paths: readonly string[], hidden: boolean, title: string): HTMLElement =>
  rowBtn({ icon: hidden ? 'eye' : 'eyeOff', title, onclick: () => setHidden(paths, !hidden) }, 'hide-btn');

const repoLead = (lead: RepoRowLead): HTMLElement =>
  lead.type === 'spinner'
    ? h('span', { class: 'spin', title: t(lead.title) })
    : h('span', { class: `dot ${lead.state === 'err' ? 'd-err' : statusClass('d', lead.state)}` });

const repoStatusLine = (statusLine: RepoRowStatusLine): HTMLElement => {
  if (statusLine.type === 'error')
    return h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: statusLine.message }));
  const branch = statusLine.branch.type === 'detached' ? t('detached') : statusLine.branch.name;
  return h(
    'div',
    { class: 'desc frow' },
    h('span', { class: 'mono branch', title: branch }, branch),
    ...statusLine.counts.map((c) => pill(c.label, c.status, t(c.title))),
    statusLine.noUpstream && h('span', { class: 'dim' }, t('noUpstream')),
    statusLine.stash !== undefined && h('span', { class: 'dim' }, `stash ${statusLine.stash}`),
  );
};

const repoRow = (r: RepoStatus, tree = false): HTMLElement => {
  const v = repoRowView(r, tree, S);
  return h(
    'div',
    {
      'data-key': `repo:${r.path}`,
      class: 'row repo' + (v.current ? ' cur' : '') + (v.hidden ? ' hidden' : ''),
      onclick: () => {
        dispatch({ type: 'section', key: PANE_KEYS.repo, closed: false });
        void select(r.path);
      },
    },
    h(
      'div',
      { class: 'title frow' },
      repoLead(v.lead),
      h('span', { class: 'fname', title: v.name.title }, v.name.text),
      v.arrows && h('span', { class: 'arrows', title: v.arrows.upstream }, `↑${v.arrows.ahead} ↓${v.arrows.behind}`),
      repoTrustButton(r),
      hideBtn([r.path], v.hidden, t(v.hideTip)),
    ),
    repoStatusLine(v.statusLine),
  );
};

const folderGroupNodes = (g: FolderGroupView): Node[] => [
  ...g.folders.map((f) =>
    folderDisclosure({
      key: f.key,
      title: f.title,
      content: h('div', { class: 'tree' }, ...folderGroupNodes(f.folderGroup)),
      count: f.count,
      extra: [
        f.dirty > 0 && pill(String(f.dirty), 'warn', t('sumDirty', { n: f.dirty })),
        hideBtn(f.hide.paths, f.hide.hidden, t(f.hide.tip, { n: f.hide.n, folder: f.hide.folder })),
      ],
    }),
  ),
  ...g.repos.flatMap(repoNodes),
];

const repoNodes = ({ repo, nested }: RepoNodeView): Node[] => [
  repoRow(repo, true),
  ...(nested.repos.length + nested.folders.length === 0
    ? []
    : [h('div', { class: 'tree', 'data-key': `nested:${repo.path}` }, ...folderGroupNodes(nested))]),
];

const viewRepos = (body: ReposBody): HTMLElement => {
  if (body.type === 'no-match') return muted(t('noRepoMatch', { q: body.query }));
  if (body.type === 'empty')
    return h(
      'div',
      { class: 'muted' },
      t(body.reason, { root: body.root }),
      body.trust && h('div', {}, trustBtn(body.trust.path, t('trustFolder', { name: body.trust.name }))),
    );
  return h(
    'div',
    { class: 'list repos' },
    ...(body.type === 'tree' ? folderGroupNodes(body.folderGroup) : body.repos.map((r) => repoRow(r))),
  );
};

const setRepoView = (v: 'flat' | 'tree'): void => {
  setPref('repoView', v);
};

const trustDir = async (path: string): Promise<void> => {
  const r = await call('trust.add', { path }, { label: t('lblTrust') });
  if (r && !r.ok) noticeError('lblTrust', r.error);
  await refresh();
};

export const dismissSkipped = (): void => {
  dispatch({ type: 'skippedClose' });
  void orca.storage.set('skipSeen', [...S.skipSeen]);
};

type CountButton = IconButton & { readonly count: number };

/** A header button that shows how many repos it stands for next to its icon. */
const countBtn = ({ count, ...button }: CountButton): HTMLElement => {
  const b = iconBtn(button);
  b.classList.add('count-btn');
  b.append(String(count));
  return b;
};

/** Stays while repos are skipped, so that the dismissed notice can be opened again. */
const skippedCounter = ({ count, open }: NonNullable<ReposActions['skipped']>): HTMLElement => {
  const b = countBtn({
    icon: 'warning',
    title: `${t('skippedCount', { n: count })}: ${t('tipShowSkipped')}`,
    count,
    onclick: () => {
      if (open) return dismissSkipped();
      dispatch({ type: 'skippedOpen' });
    },
  });
  b.classList.add('skip-btn');
  // Not `expanded` of `iconBtn`: the notice opens away from the header, and the button keeps its warning look.
  b.setAttribute('aria-expanded', String(open));
  return b;
};

const hiddenCounter = ({ count, active }: NonNullable<ReposActions['hidden']>): HTMLElement =>
  countBtn({
    icon: 'eyeOff',
    title: `${t('hiddenCount', { n: count })}: ${t('tipShowHidden')}`,
    count,
    active,
    onclick: () => {
      const before = S.selected;
      dispatch({ type: 'showHidden', on: !S.showHidden });
      if (S.selected !== before) saveView();
    },
  });

const changesFilter = (active: boolean): HTMLElement =>
  iconBtn({
    icon: 'filter',
    title: t('onlyDirty'),
    active,
    onclick: () => setPref('onlyDirty', !S.onlyDirty),
  });

const SEARCH_ID = 'q-repos';

const openSearch = (): void => {
  dispatch({ type: 'repoSearch', search: { type: 'open', query: '' } });
  renderNow();
  document.getElementById(SEARCH_ID)?.focus();
};

const closeSearch = (): void => {
  dispatch({ type: 'repoSearch', search: { type: 'closed' } });
  renderNow();
  document.querySelector<HTMLElement>('.repo-search-btn')?.focus();
};

const searchToggle = (open: boolean): HTMLElement => {
  const b = iconBtn({
    icon: 'search',
    title: t('tipRepoSearch'),
    expanded: open,
    onclick: open ? closeSearch : openSearch,
  });
  b.classList.add('repo-search-btn');
  return b;
};

const repoSearchRow = (query: string): HTMLElement =>
  h(
    'div',
    { class: 'hstack list-tools' },
    searchBox({
      id: SEARCH_ID,
      query,
      label: t('searchRepos'),
      onQuery: (text, composing) => {
        const change = { type: 'repoSearch', search: { type: 'open', query: text } } as const;
        if (composing) dispatchQuietly(change);
        else dispatch(change);
      },
      onDismiss: closeSearch,
    }),
  );

const repoActions = (a: ReposActions | undefined): Child[] =>
  a === undefined
    ? []
    : [
        searchToggle(a.searchOpen),
        a.skipped && skippedCounter(a.skipped),
        a.hidden && hiddenCounter(a.hidden),
        changesFilter(a.onlyDirty),
        ...viewToggle(a.repoView, [t('tipRepoFlat'), t('tipRepoTree')], setRepoView),
      ];

export const viewReposPane = (size: PaneSize): HTMLElement => {
  const v = reposPaneView(S, size.type === 'collapsed');
  const { query } = v;
  return viewPane({
    id: 'repos',
    size,
    title: t('paneRepos'),
    count: v.count,
    actions: repoActions(v.actions),
    ...(query !== undefined && { lead: () => [repoSearchRow(query)] }),
    body: () => viewRepos(v.body),
    scrollKey: 'repos',
  });
};

export const trustBtn = (path: string, label: string): HTMLElement => {
  return h(
    'button',
    { class: 'btn trust-btn', title: t('tipTrust', { path }), onclick: () => void trustDir(path) },
    label,
  );
};
