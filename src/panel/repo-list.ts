import { type ReadableRepo, type RepoStatus, type SkippedRepo } from '../protocol/protocol';

import { type Key } from '../core/i18n/i18n';
import { PANE_KEYS, type PaneSize } from '../core/panel/panes';
import { repoCounts } from '../core/panel/present';
import { noticeOpen } from '../core/panel/skipped';
import {
  emptyReason,
  folderGroupRepos,
  lastSegment,
  leafName,
  repoState,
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

/** The repo's change counters as pills (S = staged, M = modified, ? = untracked, ! = conflicts). */
const repoPills = (r: ReadableRepo): HTMLElement[] => repoCounts(r).map((c) => pill(c.label, c.status, t(c.title)));

const setHidden = (paths: readonly string[], hide: boolean): void => {
  const before = S.selected;
  dispatch({ type: 'hide', paths, hide });
  void orca.storage.set('hidden', [...S.hidden]);
  if (S.selected !== before) saveView();
};

const hideBtn = (paths: string[], hidden: boolean, title: string): HTMLElement =>
  rowBtn({ icon: hidden ? 'eye' : 'eyeOff', title, onclick: () => setHidden(paths, !hidden) }, 'hide-btn');

const repoRow = (r: RepoStatus, tree = false): HTMLElement => {
  const state = repoState(r);
  const hidden = S.hidden.has(r.path);
  const arrows =
    r.error === undefined &&
    r.ahead + r.behind > 0 &&
    h('span', { class: 'arrows', title: r.upstream ?? '' }, `↑${r.ahead} ↓${r.behind}`);
  return h(
    'div',
    {
      class: 'row repo' + (r.path === S.selected ? ' cur' : '') + (hidden ? ' hidden' : ''),
      onclick: () => {
        dispatch({ type: 'section', key: PANE_KEYS.repo, closed: false });
        void select(r.path);
      },
    },
    h(
      'div',
      { class: 'title frow' },
      S.fetching.has(r.path)
        ? h('span', { class: 'spin', title: t('fetchRunning') })
        : h('span', { class: `dot ${state === 'err' ? 'd-err' : statusClass('d', state)}` }),
      h('span', { class: 'fname', title: tree ? r.name : undefined }, tree ? leafName(r) : r.name),
      arrows,
      repoTrustButton(r),
      hideBtn([r.path], hidden, t(hidden ? 'tipUnhideRepo' : 'tipHideRepo')),
    ),
    r.error !== undefined
      ? h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: r.error.split('\n')[0] ?? '' }))
      : h(
          'div',
          { class: 'desc frow' },
          h(
            'span',
            { class: 'mono branch', title: r.detached ? t('detached') : r.branch },
            r.detached ? t('detached') : r.branch,
          ),
          ...repoPills(r),
          r.upstream === undefined && !r.detached && h('span', { class: 'dim' }, t('noUpstream')),
          r.stash > 0 && h('span', { class: 'dim' }, `stash ${r.stash}`),
        ),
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
