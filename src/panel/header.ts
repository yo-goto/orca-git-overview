import { type FetchResult, type RepoStatus } from '../protocol/protocol';

import { sourceText, summaryChips } from '../core/panel/present';
import { noticeOpen } from '../core/panel/skipped';
import { lastSegment } from '../core/repo/repotree';
import { fetchReport, summarize } from '../core/repo/summary';

import { pool } from './async';
import { type Child, h, iconBtn, statusClass } from './dom';
import { refresh, refreshManually, toggleAllBookmarks } from './loaders';
import { SKIP_KEYS, dismissSkipped, trustBtn } from './repo-list';
import { req } from './rpc';
import { t, S, dispatch, msg, activeRepos, rootName } from './state';
import { restoreTrustButton } from './trust-menu';

/** Concurrent fetches (like the worker's queue) and the limit per repo: the timer starts only when a fetch has started. */
const FETCH_PARALLEL = 3;

const NOTICE_OK_MS = 8_000;

const FETCH_TIMEOUT_MS = 130_000;

const fetchAll = async (): Promise<void> => {
  if (S.fetching.size) return;
  const repos = activeRepos();
  const t0 = Date.now();
  const results: FetchResult[] = [];
  dispatch({ type: 'fetchStart', notice: t('fetchRunning') });
  const fetchOne = async (r: RepoStatus): Promise<void> => {
    dispatch({ type: 'fetchRepo', path: r.path, running: true });
    try {
      const o = await req('repo.fetch', { path: r.path }, FETCH_TIMEOUT_MS);
      results.push({ name: r.name, outcome: o });
    } catch (e) {
      results.push({ name: r.name, outcome: { ok: false, error: msg(e) } });
    } finally {
      dispatch({ type: 'fetchRepo', path: r.path, running: false });
    }
  };
  try {
    await pool(repos, FETCH_PARALLEL, fetchOne);
    const report = fetchReport(results, Date.now() - t0, t);
    dispatch({ type: 'fetchDone', notice: report });
    // Everything ok: it goes away by itself; with errors it stays until clicked.
    if (results.every((x) => x.outcome.ok)) {
      setTimeout(() => {
        dispatch({ type: 'noticeExpired', notice: report });
      }, NOTICE_OK_MS);
    }
  } catch (e) {
    dispatch({ type: 'fetchDone', notice: `Fetch: ${msg(e)}` });
  }
  await refresh();
};

export const viewHeader = (): Child[] => {
  const skippedOpen = noticeOpen(S);
  return [
    S.root &&
      h(
        'div',
        {
          class: 'root-title',
          title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
        },
        h('b', { class: 'trunc' }, rootName()),
        h('span', { class: 'muted trunc' }, sourceText(S.source, t)),
      ),
    h(
      'div',
      { class: 'hstack between' },
      viewSummary(),
      h(
        'span',
        { class: 'header-actions' },
        iconBtn({ icon: 'star', title: t('tipAllBookmarks'), onclick: toggleAllBookmarks, active: S.allBookmarks }),
        iconBtn({ icon: 'refresh', title: t('tipRefresh'), onclick: () => void refreshManually() }),
        iconBtn({
          icon: 'download',
          title: t('tipFetch', { root: rootName(), n: activeRepos().length }),
          onclick: () => void fetchAll(),
        }),
      ),
    ),
    S.failure !== undefined && h('div', { class: 'notice err' }, S.failure),
    skippedOpen &&
      h(
        'div',
        { class: 'notice warn' },
        h(
          'div',
          { class: 'hstack' },
          h('span', { class: 'fill' }, t('skippedRepos', { n: S.skipped.length })),
          S.root &&
            S.skipped.some((r) => r.reason === 'outside-trusted') &&
            trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) })),
          iconBtn({ icon: 'close', title: t('tipDismissSkipped'), onclick: dismissSkipped }),
        ),
        ...S.skipped.map((r) =>
          h(
            'div',
            { class: 'hstack' },
            h(
              'span',
              { class: 'trunc fill', title: r.path },
              `${r.name}: ${t(SKIP_KEYS[r.reason], { detail: r.detail })}`,
            ),
            r.revocation !== undefined && restoreTrustButton(r.path, r.revocation),
            r.reason === 'outside-trusted' && trustBtn(r.path, t('lblTrust')),
          ),
        ),
      ),
    S.notice &&
      h(
        'div',
        {
          class: 'notice warn',
          title: t('tipDismiss'),
          onclick: () => {
            dispatch({ type: 'notice', notice: '' });
          },
        },
        S.notice,
      ),
  ];
};

/** Repo total and counts of unreadable or conflicted repos. */
const viewSummary = (): HTMLElement => {
  const repos = activeRepos();
  const s = summarize(repos);
  const chips = summaryChips(s).map((c) =>
    h(
      'span',
      {
        class: `chip ${statusClass('c', c.status)}`,
      },
      t(c.key, { n: c.n }),
    ),
  );
  return h(
    'div',
    {
      class: 'summary',
      title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
    },
    h('span', { class: 'summary-total' }, t(s.total === 1 ? 'sumRepos1' : 'sumRepos', { n: s.total })),
    ...chips,
  );
};
