import { coalesce, latest } from './async';
import { keepSelected } from '../core/repo/changes';
import { CURRENT_BRANCH } from '../core/graph/layout';
import { applyGraph, beginGraphLoad, emptyGraph } from '../core/graph/state';
import { failed, loaded, LOADING, reloading, type Remote } from '../core/remote';
import { afterScan, loadsFor, type Load } from '../core/panel/selection';
import { req } from './rpc';
import { t, type GraphState, GRAPH_PAGE, S, msg, render } from './state';
import { saveView } from './persist';

// ---- azioni
export const refresh = coalesce(() => refreshOnce());

async function refreshOnce(): Promise<void> {
  try {
    const a = await req('repos.list');
    const next = afterScan(S, a);
    S.note = next.note;
    S.repos = a.repos;
    S.root = a.root;
    S.source = a.source;
    S.workspacePath = a.workspacePath;
    S.blocked = a.blocked;
    S.skipped = a.skipped;
    S.tookMs = a.tookMs;
    S.failure = null;
    if (next.selectionGone) resetDetail(null);
    else if (S.selected) runLoads(S.selected, loadsFor('rescan', S.tab, !!S.graph), S.graph?.limit);
  } catch (e) {
    S.failure = msg(e);
  }
  render();
}

export function resetDetail(path: string | null): void {
  S.selected = path;
  S.files = LOADING;
  S.selFile = null;
  S.discard = null;
  S.discardDir = null;
  S.branches = LOADING;
  S.target = null;
  S.switchNote = null;
  S.graph = null;
  S.tree = LOADING;
  S.hist = null;
}

export function runLoads(path: string, loads: readonly Load[], graphLimit?: number): void {
  for (const load of loads) {
    if (load === 'files') void loadFiles(path);
    else if (load === 'graph') void loadGraph(path, graphLimit);
    else void loadTree(path);
  }
}

const filesTicket = latest();

async function loadFiles(path: string): Promise<void> {
  const current = filesTicket();
  S.files = reloading(S.files);
  render();
  try {
    const a = await req('repo.files', { path });
    if (S.selected === path && current()) {
      S.files = loaded(a);
      S.selFile = keepSelected(S.selFile, a.files);
      S.discard = keepSelected(S.discard, a.files);
    }
  } catch (e) {
    if (S.selected !== path || !current()) return;
    S.files = failedLoad(S.files, 'filesErr', e);
  }
  render();
}

function failedLoad<T>(r: Remote<T>, key: 'filesErr' | 'treeErr' | 'branchesErr', e: unknown): Remote<T> {
  if (r.type === 'ready') S.failure = msg(e);
  return failed(r, t(key, { msg: msg(e) }));
}

const treeTicket = latest();

async function loadTree(path: string): Promise<void> {
  const current = treeTicket();
  S.tree = reloading(S.tree);
  render();
  try {
    const a = await req('repo.tree', { path });
    if (S.selected === path && current()) S.tree = loaded(a);
  } catch (e) {
    if (S.selected !== path || !current()) return;
    S.tree = failedLoad(S.tree, 'treeErr', e);
  }
  render();
}

export async function select(path: string): Promise<void> {
  resetDetail(path);
  saveView();
  render();
  runLoads(path, loadsFor('select', S.tab, false));
  try {
    const b = await req('repo.branches', { path });
    if (S.selected === path) S.branches = loaded(b.branches);
  } catch (e) {
    if (S.selected === path) S.branches = failedLoad(S.branches, 'branchesErr', e);
  }
  render();
}

/** Carica (o ricarica) il grafo; `limit` commit dalla cima. Mantiene la selezione se il commit c'è ancora. */
export async function loadGraph(
  path: string,
  limit = GRAPH_PAGE,
  branch = S.graph?.branch ?? CURRENT_BRANCH,
): Promise<void> {
  // Un solo ticket per repo: le risposte in volo di selectCommit confrontano il ticket di S.graph.
  const G = beginGraphLoad(
    S.graph ?? {
      ...emptyGraph(limit, branch),
      layout: null,
      layoutKey: '',
      svg: null,
      ticket: latest(),
    },
    limit,
    branch,
  );
  const current = G.ticket();
  const same = (): GraphState | null => (S.graph?.ticket === G.ticket && current() ? S.graph : null);
  S.graph = G;
  render();
  try {
    const a = await req('repo.graph', {
      path,
      limit,
      remotes: S.graphRemotes,
      ...(branch ? { branch } : {}),
    });
    const g = same();
    if (!g) return;
    S.graph = { ...applyGraph(g, a), loading: false };
  } catch (e) {
    const g = same();
    if (g) S.graph = { ...g, note: t('graphErr', { msg: msg(e) }), loading: false };
  }
  render();
}
