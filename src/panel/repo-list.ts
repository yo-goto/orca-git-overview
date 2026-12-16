import { type RepoStatus, type SkippedRepo } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { PANE_KEYS, type PaneSize } from '../core/panel/panes';
import { repoRowView, type RepoRowStatusLine, type RepoRowLead } from '../core/panel/repo-row';
import { noticeOpen } from '../core/panel/skipped';
import {
  emptyReason,
  folderGroupRepos,
  lastSegment,
  repoTree,
  shownRepos,
  type FolderGroup,
} from '../core/repo/repotree';
import { dirtyCount } from '../core/repo/summary';

import { noticeError } from './actions';
import { type Child, type IconButton, h, iconBtn, rowBtn, pill, statusClass, viewToggle } from './dom';
import { refresh, select } from './loaders';
import { viewPane } from './pane';
import { saveView, setPref } from './persist';
import { call } from './rpc';
import { folderDisclosure } from './section';
import { t, S, dispatch } from './state';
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

const hideBtn = (paths: string[], hidden: boolean, title: string): HTMLElement =>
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

const folderGroupNodes = (g: FolderGroup): Node[] => {
  const out: Node[] = [];
  for (const sub of g.folderGroups) {
    const all = folderGroupRepos(sub);
    const paths = all.map((r) => r.path);
    const allHidden = paths.every((p) => S.hidden.has(p));
    const dirty = all.filter((r) => !S.hidden.has(r.path) && dirtyCount(r) > 0).length;
    const vars = { n: paths.length, folder: sub.path };
    out.push(
      folderDisclosure({
        key: 'r:' + sub.path,
        title: sub.name,
        content: h('div', { class: 'tree' }, ...folderGroupNodes(sub)),
        count: all.length,
        extra: [
          dirty > 0 && pill(String(dirty), 'warn', t('sumDirty', { n: dirty })),
          hideBtn(paths, allHidden, t(allHidden ? 'tipUnhideFolderGroup' : 'tipHideFolderGroup', vars)),
        ],
      }),
    );
  }
  out.push(...g.repos.map((r) => repoRow(r, true)));
  return out;
};

/** The open notice has its own button: the empty list offers one only when nothing else does. */
const offersRootTrust = (): boolean =>
  S.blocked !== '' || (S.repos.length === 0 && emptyReason(S) === 'noTrustedRepos' && !noticeOpen(S));

const viewRepos = (): HTMLElement => {
  const shown = shownRepos(S.repos, S);
  if (shown.length === 0)
    return h(
      'div',
      { class: 'muted' },
      t(emptyReason(S), { root: S.root }),
      offersRootTrust() && S.root && h('div', {}, trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) }))),
    );
  return h(
    'div',
    { class: 'list repos' },
    ...(S.repoView === 'tree' ? folderGroupNodes(repoTree(shown)) : shown.map((r) => repoRow(r))),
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
const skippedCounter = (open: boolean): HTMLElement => {
  const b = countBtn({
    icon: 'warning',
    title: `${t('skippedCount', { n: S.skipped.length })}: ${t('tipShowSkipped')}`,
    count: S.skipped.length,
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

const hiddenCounter = (count: number): HTMLElement =>
  countBtn({
    icon: 'eyeOff',
    title: `${t('hiddenCount', { n: count })}: ${t('tipShowHidden')}`,
    count,
    active: S.showHidden,
    onclick: () => {
      const before = S.selected;
      dispatch({ type: 'showHidden', on: !S.showHidden });
      if (S.selected !== before) saveView();
    },
  });

const changesFilter = (): HTMLElement =>
  iconBtn({
    icon: 'filter',
    title: t('onlyDirty'),
    active: S.onlyDirty,
    onclick: () => setPref('onlyDirty', !S.onlyDirty),
  });

const repoActions = (hiddenN: number): Child[] => [
  S.skipped.length > 0 && skippedCounter(noticeOpen(S)),
  hiddenN > 0 && hiddenCounter(hiddenN),
  changesFilter(),
  ...viewToggle(S.repoView, [t('tipRepoFlat'), t('tipRepoTree')], setRepoView),
];

export const viewReposPane = (size: PaneSize, hiddenN: number): HTMLElement =>
  viewPane({
    id: 'repos',
    size,
    title: t('paneRepos'),
    count: shownRepos(S.repos, S).length,
    actions: size.type === 'collapsed' ? [] : repoActions(hiddenN),
    body: viewRepos,
    scrollKey: 'repos',
  });

export const trustBtn = (path: string, label: string): HTMLElement => {
  return h(
    'button',
    { class: 'btn trust-btn', title: t('tipTrust', { path }), onclick: () => void trustDir(path) },
    label,
  );
};
