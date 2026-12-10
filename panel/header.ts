import { pool } from '../shared/async';
import { sourceText, summaryChips } from '../shared/present';
import { branchGroups, fetchReport, summarize } from '../shared/summary';
import { type FetchResult, type RepoStatus } from '../src/protocol';
import { req } from './rpc';
import { t, S, msg, activeRepos, render } from './state';
import { h } from './dom';
import { refresh } from './loaders';

/** Fetch contemporanei (come la coda del worker) e tetto per singolo repo: il timer parte solo a fetch avviato. */
export const FETCH_PARALLEL = 3;

export const NOTE_OK_MS = 8_000;

export const FETCH_TIMEOUT_MS = 130_000;

export async function fetchAll(): Promise<void> {
  if (S.fetching.size) return;
  const repos = activeRepos();
  const t0 = Date.now();
  const results: FetchResult[] = [];
  S.note = t('fetchRunning');
  S.fetching = new Set();
  render();
  const fetchOne = async (r: RepoStatus): Promise<void> => {
    S.fetching.add(r.path);
    render();
    try {
      const o = await req('repo.fetch', { path: r.path }, FETCH_TIMEOUT_MS);
      results.push({ name: r.name, error: o.error });
    } catch (e) {
      results.push({ name: r.name, error: msg(e) });
    } finally {
      S.fetching.delete(r.path);
      render();
    }
  };
  try {
    await pool(repos, FETCH_PARALLEL, fetchOne);
    const report = fetchReport(results, Date.now() - t0, t);
    S.note = report;
    // Esito tutto ok: sparisce da solo; con errori resta finché non si clicca.
    if (!results.some((x) => x.error)) {
      setTimeout(() => {
        if (S.note === report) {
          S.note = '';
          render();
        }
      }, NOTE_OK_MS);
    }
  } catch (e) {
    S.note = `Fetch: ${msg(e)}`;
  } finally {
    S.fetching = new Set();
  }
  await refresh();
}

/** Barra di riepilogo del gruppo: quanti repo, quanti da guardare. */
export function viewSummary(): HTMLElement {
  const repos = activeRepos();
  const s = summarize(repos);
  const chips = summaryChips(s).map((c) =>
    h(
      'span',
      {
        class: c.cls ? `chip ${c.cls}` : 'chip',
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
}
