import { type Key } from '../shared/i18n';
import {
  emptyReason,
  groupRepos,
  lastSegment,
  leafName,
  losesSelection,
  repoState,
  repoTree,
  shownRepos,
  type RepoGroup,
} from '../shared/repotree';
import { openNote, repoCounts } from '../shared/present';
import { dirtyCount } from '../shared/summary';
import { type RepoStatus, type SkippedRepo } from '../src/protocol';
import { call } from './rpc';
import { t, S, render } from './state';
import { h, rowBtn, pill } from './dom';
import { saveView } from './persist';
import { dirSection } from './section';
import { refresh, resetDetail, select } from './loaders';

export const SKIP_KEYS: Record<SkippedRepo['reason'], Key> = {
  'outside-trusted': 'skipOutsideTrusted',
  'bad-git': 'skipBadGit',
  'gitdir-outside': 'skipGitdirOutside',
  'risky-config': 'skipRiskyConfig',
  'config-error': 'skipConfigError',
};

/** Contatori delle modifiche del repo come pillole (S = staged, M = modificati, ? = non tracciati, ! = conflitti). */
export const repoPills = (r: RepoStatus): HTMLElement[] => repoCounts(r).map((c) => pill(c.label, c.cls, t(c.title)));

export function setHidden(paths: string[], hide: boolean): void {
  for (const p of paths) {
    if (hide) S.hidden.add(p);
    else S.hidden.delete(p);
  }
  void orca.storage.set('hidden', [...S.hidden]);
  if (losesSelection(S.selected, S.hidden, S.showHidden)) {
    resetDetail(null);
    saveView();
  }
  render();
}

export const hideBtn = (paths: string[], hidden: boolean, title: string): HTMLElement =>
  rowBtn(hidden ? 'eye' : 'eyeOff', title, () => setHidden(paths, !hidden), 'hide-btn');

export function repoRow(r: RepoStatus, tree = false): HTMLElement {
  const state = repoState(r);
  const hidden = S.hidden.has(r.path);
  const arrows =
    !r.error &&
    r.ahead + r.behind > 0 &&
    h('span', { class: 'arrows', title: r.upstream ?? '' }, `↑${r.ahead} ↓${r.behind}`);
  return h(
    'div',
    {
      class: 'item repo' + (r.path === S.selected ? ' cur' : '') + (hidden ? ' hidden' : ''),
      onclick: () => void select(r.path),
    },
    h(
      'div',
      { class: 'title frow' },
      S.fetching.has(r.path)
        ? h('span', { class: 'spin', title: t('fetchRunning') })
        : h('span', { class: `dot d-${state}` }),
      h('span', { class: 'fname', title: tree ? r.name : false }, tree ? leafName(r) : r.name),
      arrows,
      hideBtn([r.path], hidden, t(hidden ? 'tipUnhideRepo' : 'tipHideRepo')),
    ),
    r.error
      ? h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: r.error.split('\n')[0] }))
      : h(
          'div',
          { class: 'desc frow' },
          h(
            'span',
            { class: 'mono branch', title: r.detached ? t('detached') : r.branch },
            r.detached ? t('detached') : r.branch,
          ),
          ...repoPills(r),
          !r.upstream && !r.detached && h('span', { class: 'dim' }, t('noUpstream')),
          r.stash > 0 && h('span', { class: 'dim' }, `stash ${r.stash}`),
        ),
  );
}

export function repoGroupNodes(g: RepoGroup): Node[] {
  const out: Node[] = [];
  for (const sub of g.groups) {
    const all = groupRepos(sub);
    const paths = all.map((r) => r.path);
    const allHidden = paths.every((p) => S.hidden.has(p));
    const dirty = all.filter((r) => !S.hidden.has(r.path) && dirtyCount(r) > 0).length;
    const vars = { n: paths.length, group: sub.path };
    out.push(
      dirSection('r:' + sub.path, sub.name, h('div', { class: 'tree' }, ...repoGroupNodes(sub)), true, all.length, [
        dirty > 0 && pill(String(dirty), 'p-warn', t('sumDirty', { n: dirty })),
        hideBtn(paths, allHidden, t(allHidden ? 'tipUnhideGroup' : 'tipHideGroup', vars)),
      ]),
    );
  }
  out.push(...g.repos.map((r) => repoRow(r, true)));
  return out;
}

export function viewRepos(): HTMLElement {
  const shown = shownRepos(S.repos, S);
  if (shown.length === 0)
    return h(
      'div',
      { class: 'muted' },
      t(emptyReason(S), { root: S.root }),
      S.blocked && S.root && h('div', {}, trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) }))),
    );
  return h(
    'div',
    { class: 'list repos' },
    ...(S.repoView === 'tree' ? repoGroupNodes(repoTree(shown)) : shown.map((r) => repoRow(r))),
  );
}

export function setRepoView(v: 'flat' | 'tree'): void {
  S.repoView = v;
  void orca.storage.set('repoView', v);
  render();
}

export async function openRepo(repo: RepoStatus): Promise<void> {
  const r = await call(t('lblOpenWorkspace'), 'repo.open', { path: repo.path });
  if (r) {
    S.note = openNote(r.opened, 'reasonNoWorkspace', repo.path, t);
    render();
  }
}

export async function trustDir(path: string): Promise<void> {
  const r = await call(t('lblTrust'), 'trust.add', { path });
  if (r?.error) S.note = `${t('lblTrust')}: ${r.error}`;
  await refresh();
}

export function trustBtn(path: string, label: string): HTMLElement {
  return h(
    'button',
    { class: 'btn trust-btn', title: t('tipTrust', { path }), onclick: () => void trustDir(path) },
    label,
  );
}
