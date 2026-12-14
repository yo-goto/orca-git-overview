import { CURRENT_BRANCH } from '../core/graph/layout';
import { type SearchTab } from '../core/panel/listquery';
import { loadsFor, type Load } from '../core/panel/selection';

import { coalesce } from './async';
import { saveView } from './persist';
import { req, invalidateRequests } from './rpc';
import { t, GRAPH_PAGE, S, dispatch, msg, render } from './state';

export const trustChanged = (paths: readonly string[]): void => {
  invalidateRequests();
  dispatch({ type: 'trustRevoked', paths });
  saveView();
  render();
  void refresh();
};

// ---- actions
export const refresh = coalesce(() => refreshOnce());

const refreshOnce = async (): Promise<void> => {
  try {
    const scan = await req('repos.list');
    dispatch({ type: 'scanned', scan });
    if (S.selected !== undefined)
      runLoads(S.selected, loadsFor('rescan', S.tab, S.graph !== undefined), S.graph?.limit);
  } catch (e) {
    dispatch({ type: 'scanFailed', failure: msg(e) });
  }
  render();
};

export const refreshRepo = async (path: string): Promise<void> => {
  if (S.selected === path) runLoads(path, loadsFor('rescan', S.tab, S.graph !== undefined), S.graph?.limit);
  try {
    dispatch({ type: 'repoRead', repo: await req('repo.status', { path }) });
  } catch {
    await refresh();
    return;
  }
  render();
};

export const resetRepoPane = (path: string | undefined): void => {
  dispatch({ type: 'select', path });
};

export const runLoads = (path: string, loads: readonly Load[], graphLimit?: number): void => {
  for (const load of loads) {
    if (load === 'files') void loadFiles(path);
    else if (load === 'graph') void loadGraph(path, graphLimit);
    else void loadTree(path);
  }
};

const loadFiles = async (path: string): Promise<void> => {
  dispatch({ type: 'filesLoading' });
  const load = S.filesLoad;
  render();
  try {
    const value = await req('repo.files', { path });
    dispatch({ type: 'filesLoaded', path, load, value });
  } catch (e) {
    dispatch({ type: 'filesFailed', path, load, failure: msg(e), message: t('filesErr', { msg: msg(e) }) });
  }
  render();
};

const loadTree = async (path: string): Promise<void> => {
  dispatch({ type: 'treeLoading' });
  const load = S.treeLoad;
  render();
  try {
    const value = await req('repo.tree', { path });
    dispatch({ type: 'treeLoaded', path, load, value });
  } catch (e) {
    dispatch({ type: 'treeFailed', path, load, failure: msg(e), message: t('treeErr', { msg: msg(e) }) });
  }
  render();
};

/** Runs the content search typed in the box of `tab`, in the selected repo (Bookmarks: only under the bookmarks). */
export const searchContents = async (tab: SearchTab): Promise<void> => {
  const path = S.selected;
  const before = S.lastId;
  dispatch({ type: 'grepStart', tab });
  const g = S.grep[tab];
  if (path === undefined || !g || S.lastId === before) return;
  const { load, query } = g;
  const paths = tab === 'bookmarks' ? S.bookmarks[path] : undefined;
  render();
  try {
    const value = await req('repo.grep', { path, query, ...(paths ? { paths } : {}) });
    dispatch({ type: 'grepLoaded', tab, path, load, value });
  } catch (e) {
    dispatch({ type: 'grepFailed', tab, path, load, message: t('grepErr', { msg: msg(e) }) });
  }
  render();
};

export const select = async (path: string): Promise<void> => {
  resetRepoPane(path);
  dispatch({ type: 'branchesLoading' });
  const load = S.branchesLoad;
  saveView();
  render();
  runLoads(path, loadsFor('select', S.tab, false));
  try {
    const b = await req('repo.branches', { path });
    dispatch({ type: 'branchesLoaded', path, load, branches: b.branches });
  } catch (e) {
    dispatch({ type: 'branchesFailed', path, load, failure: msg(e), message: t('branchesErr', { msg: msg(e) }) });
  }
  render();
};

/** Loads (or reloads) the graph; `limit` commits from the top. Keeps the selection if the commit is still there. */
export const loadGraph = async (
  path: string,
  limit = GRAPH_PAGE,
  branch = S.graph?.branch ?? CURRENT_BRANCH,
): Promise<void> => {
  dispatch({ type: 'graphLoading', limit, branch });
  const load = S.graph?.load ?? 0;
  render();
  try {
    const page = await req('repo.graph', {
      path,
      limit,
      remotes: S.graphRemotes,
      ...(branch ? { branch } : {}),
    });
    if (S.graph?.load !== load) return;
    dispatch({ type: 'graphLoaded', load, page });
  } catch (e) {
    dispatch({ type: 'graphFailed', load, notice: t('graphErr', { msg: msg(e) }) });
  }
  render();
};
