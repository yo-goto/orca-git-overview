import { coalesce, latest } from '../shared/async';
import { keepSelected } from '../shared/changes';
import { applyGraph, beginGraphLoad, emptyGraph } from '../shared/graphstate';
import { afterScan, loadsFor, type Load } from '../shared/selection';
import { req } from './rpc';
import { t, type GraphState, GRAPH_PAGE, S, msg, render } from './state';
import { saveView } from './persist';

// ---- azioni
export const refresh = coalesce(() => refreshOnce());

export async function refreshOnce(): Promise<void> {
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
  S.files = [];
  S.filesTotal = 0;
  S.selFile = null;
  S.branches = [];
  S.target = null;
  S.switchNote = null;
  S.graph = null;
  S.tree = null;
  S.hist = null;
}

export function runLoads(path: string, loads: Load[], graphLimit?: number): void {
  for (const load of loads) {
    if (load === 'files') void loadFiles(path);
    else if (load === 'graph') void loadGraph(path, graphLimit);
    else void loadTree(path);
  }
}

export const filesTicket = latest();

export async function loadFiles(path: string): Promise<void> {
  const current = filesTicket();
  S.filesLoading = true;
  render();
  try {
    const a = await req('repo.files', { path });
    if (S.selected === path && current()) {
      S.files = a.files;
      S.filesTotal = a.total;
      S.selFile = keepSelected(S.selFile, a.files);
    }
  } catch (e) {
    S.failure = msg(e);
  }
  if (current()) S.filesLoading = false;
  render();
}

export const treeTicket = latest();

export async function loadTree(path: string): Promise<void> {
  const current = treeTicket();
  try {
    const a = await req('repo.tree', { path });
    if (S.selected === path && current()) S.tree = a;
  } catch (e) {
    S.failure = msg(e);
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
    if (S.selected === path) S.branches = b.branches;
  } catch (e) {
    S.failure = msg(e);
  }
  render();
}

/** Carica (o ricarica) il grafo; `limit` commit dalla cima. Mantiene la selezione se il commit c'è ancora. */
export async function loadGraph(path: string, limit = GRAPH_PAGE, branch = S.graph?.branch ?? ''): Promise<void> {
  // Un solo oggetto per repo: le risposte in volo di selectCommit confrontano l'identità di S.graph.
  const G: GraphState = S.graph ?? {
    ...emptyGraph(limit, branch),
    layout: null,
    layoutKey: '',
    svg: null,
    ticket: latest(),
  };
  beginGraphLoad(G, limit, branch);
  const current = G.ticket();
  S.graph = G;
  render();
  try {
    const a = await req('repo.graph', {
      path,
      limit,
      remotes: S.graphRemotes,
      ...(branch ? { branch } : {}),
    });
    if (S.graph !== G || !current()) return;
    applyGraph(G, a);
  } catch (e) {
    if (S.graph === G && current()) G.note = t('graphErr', { msg: msg(e) });
  }
  if (current()) G.loading = false;
  render();
}
