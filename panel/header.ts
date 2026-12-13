import { type FetchResult, type RepoStatus } from '../protocol/protocol';

import { sourceText, summaryChips } from '../core/panel/present';
import { noticeOpen } from '../core/panel/skipped';
import { lastSegment } from '../core/repo/repotree';
import { branchGroups, fetchReport, summarize } from '../core/repo/summary';

import { pool } from './async';
import { type Child, h, iconBtn, checkbox, viewToggle, statusClass } from './dom';
import { refresh } from './loaders';
import { saveView, setPref } from './persist';
import { SKIP_KEYS, setRepoView, trustBtn } from './repo-list';
import { req } from './rpc';
import { t, S, dispatch, msg, activeRepos, groupName, render } from './state';

/** Concurrent fetches (like the worker's queue) and the limit per repo: the timer starts only when a fetch has started. */
const FETCH_PARALLEL = 3;

const NOTE_OK_MS = 8_000;

const FETCH_TIMEOUT_MS = 130_000;

const fetchAll = async (): Promise<void> => {
  if (S.fetching.size) return;
  const repos = activeRepos();
  const t0 = Date.now();
  const results: FetchResult[] = [];
  dispatch({ type: 'fetchStart', note: t('fetchRunning') });
  render();
  const fetchOne = async (r: RepoStatus): Promise<void> => {
    dispatch({ type: 'fetchRepo', path: r.path, running: true });
    render();
    try {
      const o = await req('repo.fetch', { path: r.path }, FETCH_TIMEOUT_MS);
      results.push({ name: r.name, outcome: o });
    } catch (e) {
      results.push({ name: r.name, outcome: { ok: false, error: msg(e) } });
    } finally {
      dispatch({ type: 'fetchRepo', path: r.path, running: false });
      render();
    }
  };
  try {
    await pool(repos, FETCH_PARALLEL, fetchOne);
    const report = fetchReport(results, Date.now() - t0, t);
    dispatch({ type: 'fetchDone', note: report });
    // Everything ok: it goes away by itself; with errors it stays until clicked.
    if (results.every((x) => x.outcome.ok)) {
      setTimeout(() => {
        dispatch({ type: 'noteExpired', note: report });
        render();
      }, NOTE_OK_MS);
    }
  } catch (e) {
    dispatch({ type: 'fetchDone', note: `Fetch: ${msg(e)}` });
  }
  await refresh();
};

const dismissSkipped = (): void => {
  dispatch({ type: 'skippedClose' });
  void orca.storage.set('skipSeen', [...S.skipSeen]);
  render();
};

/** Stays while repos are skipped, so that the dismissed notice can be opened again. */
const skippedCounter = (open: boolean): HTMLElement =>
  h(
    'button',
    {
      class: 'btn skip-btn st-warn',
      title: t('tipShowSkipped'),
      'aria-expanded': String(open),
      onclick: () => {
        if (open) return dismissSkipped();
        dispatch({ type: 'skippedOpen' });
        render();
      },
    },
    t('skippedCount', { n: S.skipped.length }),
  );

export const viewHeader = (hiddenN: number): Child[] => {
  const skippedOpen = noticeOpen(S);
  return [
    S.root &&
      h(
        'div',
        {
          class: 'group',
          title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
        },
        h('b', { class: 'trunc' }, groupName()),
        h('span', { class: 'muted trunc' }, sourceText(S.source, t)),
      ),
    h(
      'div',
      { class: 'row between' },
      viewSummary(),
      h(
        'span',
        { class: 'row' },
        iconBtn({ icon: 'refresh', title: t('tipRefresh'), onclick: () => void refresh() }),
        iconBtn({
          icon: 'download',
          title: t('tipFetch', { group: groupName(), n: activeRepos().length }),
          onclick: () => void fetchAll(),
        }),
      ),
    ),
    h(
      'div',
      { class: 'row between' },
      checkbox(t('onlyDirty'), S.onlyDirty, (on) => {
        setPref('onlyDirty', on);
        render();
      }),
      h(
        'span',
        { class: 'row' },
        S.skipped.length > 0 && skippedCounter(skippedOpen),
        hiddenN > 0 &&
          h(
            'button',
            {
              class: 'btn' + (S.showHidden ? ' primary' : ''),
              title: t('tipShowHidden'),
              onclick: () => {
                const before = S.selected;
                dispatch({ type: 'showHidden', on: !S.showHidden });
                if (S.selected !== before) saveView();
                render();
              },
            },
            t('hiddenCount', { n: hiddenN }),
          ),
        ...viewToggle(S.repoView, [t('tipRepoFlat'), t('tipRepoTree')], setRepoView),
      ),
    ),
    S.failure !== undefined && h('div', { class: 'note err' }, S.failure),
    skippedOpen &&
      h(
        'div',
        { class: 'note warn' },
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'fill' }, t('skippedRepos', { n: S.skipped.length })),
          S.root &&
            S.skipped.some((r) => r.reason === 'outside-trusted') &&
            trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) })),
          iconBtn({ icon: 'close', title: t('tipDismissSkipped'), onclick: dismissSkipped }),
        ),
        ...S.skipped.map((r) =>
          h(
            'div',
            { class: 'row' },
            h(
              'span',
              { class: 'trunc fill', title: r.path },
              `${r.name}: ${t(SKIP_KEYS[r.reason], { detail: r.detail })}`,
            ),
            r.reason === 'outside-trusted' && trustBtn(r.path, t('lblTrust')),
          ),
        ),
      ),
    S.note &&
      h(
        'div',
        {
          class: 'note warn',
          title: t('tipDismiss'),
          onclick: () => {
            dispatch({ type: 'note', note: '' });
            render();
          },
        },
        S.note,
      ),
  ];
};

/** Summary bar of the group: how many repos, how many to look at. */
const viewSummary = (): HTMLElement => {
  const repos = activeRepos();
  const s = summarize(repos);
  const chips = summaryChips(s).map((c) =>
    h(
      'span',
      {
        class: c.status ? `chip ${statusClass('c', c.status)}` : 'chip',
        title:
          c.key === 'sumBranches' &&
          branchGroups(repos)
            .map((g) => `${g.detached ? t('detached') : g.branch}: ${g.repos.join(', ')}`)
            .join('\n'),
      },
      t(c.key, { n: c.n }),
    ),
  );
  return h(
    'div',
    {
      class: 'chips',
      title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
    },
    ...chips,
  );
};
