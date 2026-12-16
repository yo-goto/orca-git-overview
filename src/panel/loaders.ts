import { CURRENT_BRANCH } from '../core/graph/layout';
import { type SearchTab } from '../core/panel/listquery';
import { PANE_KEYS } from '../core/panel/panes';
import { loadsFor, type Load } from '../core/panel/selection';
import { bookmarkedRepos } from '../core/repo/bookmarks';

import { coalesce, latest, pool } from './async';
import { holdScroll, paneScroll, saveView, setPref } from './persist';
import { req, invalidateRequests } from './rpc';
import { t, GRAPH_PAGE, S, dispatch, msg } from './state';

export const trustChanged = (paths: readonly string[]): void => {
  invalidateRequests();
  dispatch({ type: 'trustRevoked', paths });
  saveView();
  void refresh();
};

/** Repos read at a time for the all bookmarks view (two requests each). */
const CONTENTS_PARALLEL = 3;

// ---- actions
const loadContents = async (paths: readonly string[]): Promise<void> => {
  dispatch({ type: 'contentsLoading', paths });
  const loads = paths.map((path) => ({ path, load: S.repoContents[path]?.load ?? 0 }));
  await pool(loads, CONTENTS_PARALLEL, async ({ path, load }) => {
    try {
      const [{ files }, tree] = await Promise.all([req('repo.files', { path }), req('repo.tree', { path })]);
      dispatch({ type: 'contentsLoaded', path, load, value: { files, tree } });
    } catch (e) {
      dispatch({ type: 'contentsFailed', path, load, failure: msg(e), message: t('treeErr', { msg: msg(e) }) });
    }
  });
};

const loadAllBookmarks = (): Promise<void> =>
  loadContents(bookmarkedRepos(S.repos, S.hidden, S.bookmarks).map((r) => r.path));

export const toggleAllBookmarks = (): void => {
  const on = !S.allBookmarks;
  if (on) holdScroll(paneScroll());
  setPref('allBookmarks', on);
  if (on) void loadAllBookmarks();
};

/** Runs the content search typed in the all bookmarks view, in every repo it lists. */
export const searchAllBookmarks = async (): Promise<void> => {
  const before = S.lastId;
  const paths = bookmarkedRepos(S.repos, S.hidden, S.bookmarks).map((r) => r.path);
  dispatch({ type: 'repoGrepStart', paths });
  if (S.lastId === before) return;
  const searches = Object.entries(S.repoGreps).map(([path, g]) => ({ path, ...g }));
  await pool(searches, CONTENTS_PARALLEL, async ({ path, load, query }) => {
    try {
      const value = await req('repo.grep', { path, query, paths: S.bookmarks[path] ?? [] });
      dispatch({ type: 'repoGrepLoaded', path, load, value });
    } catch (e) {
      dispatch({ type: 'repoGrepFailed', path, load, message: t('grepErr', { msg: msg(e) }) });
    }
  });
};

/** Leaves the all bookmarks view for the Repo pane of `path`. */
export const openFromAllBookmarks = (path: string): void => {
  setPref('allBookmarks', false);
  dispatch({ type: 'section', key: PANE_KEYS.repo, closed: false });
  void select(path);
};

export const refresh = coalesce(() => refreshOnce());

export const refreshManually = async (): Promise<void> => {
  await refresh();
  if (S.selected !== undefined && S.tab === 'pr') await loadPr(S.selected);
};

/** Whether what is on screen was read before the workspace was left, and is still to be read again. */
let showingCached = false;
/** Counts the switches to a cached workspace: a scan asked before one of them is of the workspace left. */
let switches = 0;
const activeRequest = latest();

const showCached = (workspaceId: string): void => {
  const before = S.workspaceId;
  dispatch({ type: 'switched', workspaceId, left: paneScroll() });
  if (S.workspaceId === before) return;
  switches++;
  showingCached = true;
  saveView();
};

/**
 * Shows a workspace seen before without waiting for the scan, which takes seconds with many repos. Orca leaves the id
 * in the event of a folder workspace; without a remembered one, the worker is asked.
 */
export const showActiveWorkspace = async (hint: string | undefined): Promise<void> => {
  const current = activeRequest();
  if (hint !== undefined && S.workspaces.has(hint)) {
    showCached(hint);
    return;
  }
  let workspaceId: string | undefined;
  try {
    ({ workspaceId } = await req('workspace.active'));
  } catch {
    return; // the scan that follows shows it, and reports what fails
  }
  if (current() && workspaceId !== undefined) showCached(workspaceId);
};

const refreshOnce = async (): Promise<void> => {
  const asked = switches;
  try {
    const scan = await req('repos.list');
    if (asked !== switches && scan.workspaceId !== S.workspaceId) {
      void refresh(); // queued after this round: it reads the workspace now shown
      return;
    }
    const before = { root: S.root, selected: S.selected, workspaceId: S.workspaceId };
    dispatch({ type: 'scanned', scan, left: paneScroll() });
    const switched = S.workspaceId !== before.workspaceId;
    const opening = switched || showingCached || before.root === '';
    showingCached = false;
    // A pane that is new on screen is read as a selection reads it, a shown one as a rescan does.
    if (S.selected !== undefined && opening) openSelected(S.selected);
    else if (S.selected !== undefined) reloadSelected(S.selected);
    if (switched) {
      saveView();
      if (Object.keys(S.repoGreps).length > 0) void searchAllBookmarks();
    }
    // Awaited: a refresh that starts before the reads end would drop their answers every time.
    if (S.allBookmarks) await loadAllBookmarks();
  } catch (e) {
    dispatch({ type: 'scanFailed', failure: msg(e) });
  }
};

export const refreshRepo = async (path: string): Promise<void> => {
  if (S.selected === path) reloadSelected(path);
  if (S.allBookmarks && S.bookmarks[path]) void loadContents([path]);
  try {
    dispatch({ type: 'repoRead', repo: await req('repo.status', { path }) });
  } catch {
    await refresh();
    return;
  }
};

export const refreshRepoManually = async (path: string): Promise<void> => {
  await refreshRepo(path);
  if (S.selected === path && S.tab === 'pr') await loadPr(path);
};

const openSelected = (path: string): void => {
  void loadBranches(path);
  const loads = loadsFor('select', S.tab, false);
  // A graph kept from the workspace is read again even if another tab is shown: opening its tab does not read it.
  runLoads(path, S.graph && !loads.includes('graph') ? [...loads, 'graph'] : loads, S.graph?.limit);
  for (const tab of ['explorer', 'bookmarks'] as const) if (S.grep[tab]) void searchContents(tab);
};

const reloadSelected = (path: string): void => {
  void loadBranches(path);
  runLoads(path, loadsFor('rescan', S.tab, S.graph !== undefined), S.graph?.limit);
};

export const resetRepoPane = (path: string | undefined): void => {
  dispatch({ type: 'select', path });
};

export const runLoads = (path: string, loads: readonly Load[], graphLimit?: number): void => {
  for (const load of loads) {
    if (load === 'files') void loadFiles(path);
    else if (load === 'graph') void loadGraph(path, graphLimit);
    else if (load === 'pr') void loadPr(path);
    else void loadTree(path);
  }
};

const loadFiles = async (path: string): Promise<void> => {
  dispatch({ type: 'filesLoading' });
  const load = S.filesLoad;
  try {
    const value = await req('repo.files', { path });
    dispatch({ type: 'filesLoaded', path, load, value });
  } catch (e) {
    dispatch({ type: 'filesFailed', path, load, failure: msg(e), message: t('filesErr', { msg: msg(e) }) });
  }
};

const loadBranches = async (path: string): Promise<void> => {
  dispatch({ type: 'branchesLoading' });
  const load = S.branchesLoad;
  try {
    const { branches } = await req('repo.branches', { path });
    dispatch({ type: 'branchesLoaded', path, load, branches });
  } catch (e) {
    dispatch({ type: 'branchesFailed', path, load, failure: msg(e), message: t('branchesErr', { msg: msg(e) }) });
  }
};

const loadPr = async (path: string): Promise<void> => {
  if (!S.prEnabled) return;
  dispatch({ type: 'prLoading' });
  const load = S.prLoad;
  try {
    const outcome = await req('repo.pr', { path }, 60_000);
    dispatch({ type: 'prLoaded', path, load, outcome });
  } catch (e) {
    dispatch({ type: 'prFailed', path, load, failure: msg(e), message: t('prErr', { msg: msg(e) }) });
  }
};

const loadTree = async (path: string): Promise<void> => {
  dispatch({ type: 'treeLoading' });
  const load = S.treeLoad;
  try {
    const value = await req('repo.tree', { path });
    dispatch({ type: 'treeLoaded', path, load, value });
  } catch (e) {
    dispatch({ type: 'treeFailed', path, load, failure: msg(e), message: t('treeErr', { msg: msg(e) }) });
  }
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
  try {
    const value = await req('repo.grep', { path, query, ...(paths ? { paths } : {}) });
    dispatch({ type: 'grepLoaded', tab, path, load, value });
  } catch (e) {
    dispatch({ type: 'grepFailed', tab, path, load, message: t('grepErr', { msg: msg(e) }) });
  }
};

export const select = async (path: string): Promise<void> => {
  resetRepoPane(path);
  const branches = loadBranches(path);
  saveView();
  runLoads(path, loadsFor('select', S.tab, false));
  await branches;
};

/** Loads (or reloads) the graph; `limit` commits from the top. Keeps the selection if the commit is still there. */
export const loadGraph = async (
  path: string,
  limit = GRAPH_PAGE,
  branch = S.graph?.branch ?? CURRENT_BRANCH,
): Promise<void> => {
  dispatch({ type: 'graphLoading', limit, branch });
  const load = S.graph?.load ?? 0;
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
};
