import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile, ReadableRepo, RepoStatus } from '../../src/protocol/protocol';

import { isSearchable } from '../../src/core/git/grep';
import { initialState, update, type Msg, type PanelState } from '../../src/core/panel/model';
import { TABS } from '../../src/core/panel/prefs';
import { LOADING } from '../../src/core/remote';

const PATHS = ['/w/a', '/w/b', '/w/c'];
const repo = (path: string): ReadableRepo => ({
  name: path,
  path,
  branch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged: 0,
  untracked: 0,
  conflicts: 0,
  stash: 0,
  lastCommitSubject: '',
  linkedWorktree: false,
});

const FILES: readonly ChangedFile[] = [
  { path: 'a', statusLetter: 'M', changeGroup: 'unstaged' },
  { path: 'a', statusLetter: 'A', changeGroup: 'staged' },
  { path: 'b', statusLetter: '?', changeGroup: 'untracked' },
];

const path = fc.constantFrom(...PATHS);
const searchTab = fc.constantFrom('explorer' as const, 'bookmarks' as const);
const fileSel = fc.constantFrom(...FILES).map(({ path: p, changeGroup }) => ({ path: p, changeGroup }));
const files = fc.subarray([...FILES]).map((list) => ({ files: list, total: list.length }));
// Which request an answer belongs to: the latest one, the one before it, or one never made
const which = fc.constantFrom('latest' as const, 'previous' as const, 'unknown' as const);
type Which = 'latest' | 'previous' | 'unknown';

// One repo read again: a listed repo with other counters, one that cannot be read, or one the scan no longer has
const readRepo: fc.Arbitrary<RepoStatus> = fc.oneof(
  fc
    .tuple(fc.constantFrom(...PATHS, '/w/gone'), fc.nat(3), fc.nat(3))
    .map(([p, staged, ahead]): RepoStatus => ({ ...repo(p), staged, ahead })),
  path.map((p): RepoStatus => ({ name: p, path: p, error: 'e' })),
);

// Messages whose effect does not depend on a load number
const plainMsg: fc.Arbitrary<Msg> = fc.oneof(
  fc
    .shuffledSubarray([...TABS], { minLength: TABS.length })
    .map((tabOrder): Msg => ({ type: 'pref', values: { tabOrder } })),
  fc.subarray(PATHS).map((paths): Msg => ({ type: 'trustRevoked', paths })),
  fc
    .record({
      prEnabled: fc.boolean(),
      changesLayout: fc.constantFrom('vscode' as const, 'split' as const),
      clickOpens: fc.boolean(),
      fileIcons: fc.boolean(),
      bookmarkPathDisplay: fc.constantFrom('start' as const, 'middle' as const),
    })
    .map((values): Msg => ({ type: 'viewSettings', values })),
  readRepo.map((r): Msg => ({ type: 'repoRead', repo: r })),
  fc
    .tuple(fc.subarray(PATHS, { minLength: 1 }), fc.constantFrom(undefined, 'a', 'b'))
    .map(([paths, workspaceId]): Msg => ({
      type: 'scanned',
      scan: {
        root: '/w',
        source: '',
        workspacePath: '/w',
        workspaceId,
        blocked: '',
        repos: paths.map(repo),
        skipped: [],
        tookMs: 1,
      },
    })),
  fc.constant<Msg>({ type: 'workspaceSaved', scroll: { scroll: 3, reposScroll: 4 } }),
  fc.constant<Msg>({ type: 'reposScrollRestored' }),
  fc
    .constantFrom('a', 'b')
    .map((workspaceId): Msg => ({ type: 'switched', workspaceId, left: { scroll: 1, reposScroll: 2 } })),
  fc.option(path, { nil: undefined }).map((p): Msg => ({ type: 'select', path: p })),
  fc.constant<Msg>({ type: 'filesLoading' }),
  fc.constant<Msg>({ type: 'treeLoading' }),
  fc.constant<Msg>({ type: 'branchesLoading' }),
  fc.constant<Msg>({ type: 'prLoading' }),
  fc
    .record({ id: fc.constantFrom('PR_a', 'PR_b'), file: fc.constantFrom('a', 'b'), viewed: fc.boolean() })
    .map((v): Msg => ({ type: 'prViewing', ...v })),
  fc
    .record({ id: fc.constantFrom('PR_a', 'PR_b'), file: fc.constantFrom('a', 'b'), ok: fc.boolean() })
    .map((v): Msg => ({ type: 'prViewed', ...v })),
  fc.constantFrom('a', 'b').map((file): Msg => ({ type: 'historyOpen', file, notice: '' })),
  fc.constant<Msg>({ type: 'historyClose' }),
  fc
    .constantFrom('', 'HEAD', 'a', 'refs/remotes/origin/a')
    .map((branch): Msg => ({ type: 'graphLoading', limit: 300, branch })),
  fc.constantFrom(...TABS).map((tab): Msg => ({ type: 'pref', values: { tab } })),
  fc.tuple(fc.subarray(PATHS), fc.boolean()).map(([paths, hide]): Msg => ({ type: 'hide', paths, hide })),
  fc.boolean().map((on): Msg => ({ type: 'showHidden', on })),
  fileSel.map((file): Msg => ({ type: 'selectFile', file })),
  fileSel.map((file): Msg => ({ type: 'discardAsk', file })),
  fc.constantFrom('a', 'b').map((key): Msg => ({ type: 'discardAskDir', key, section: 'changes' })),
  fc.constant<Msg>({ type: 'discardClear' }),
  path.map((repo): Msg => ({ type: 'showInChanges', repo, path: 'a' })),
  fc.boolean().map((on): Msg => ({ type: 'pref', values: { allBookmarks: on } })),
  fc.boolean().map((on): Msg => ({ type: 'pref', values: { changesBookmarked: on } })),
  fc.constantFrom('', 'a').map((text): Msg => ({ type: 'allBookmarksQuery', text })),
  fc.subarray(PATHS).map((paths): Msg => ({ type: 'contentsLoading', paths })),
  fc.constantFrom('path' as const, 'content' as const).map((mode): Msg => ({ type: 'allBookmarksSearchMode', mode })),
  fc.subarray(PATHS).map((paths): Msg => ({ type: 'repoGrepStart', paths })),
  path.map((repo): Msg => ({ type: 'undoAsk', repo })),
  fc.boolean().map((on): Msg => ({ type: 'undoing', on })),
  fc.tuple(path, fc.constantFrom('', 'old')).map(([repo, message]): Msg => ({ type: 'undone', repo, message })),
  fc.boolean().map((on): Msg => ({ type: 'committing', on })),
  fc.constant<Msg>({ type: 'skippedOpen' }),
  fc.constantFrom('', 'a').map((query): Msg => ({ type: 'repoSearch', search: { type: 'open', query } })),
  fc.constant<Msg>({ type: 'repoSearch', search: { type: 'closed' } }),
  fc.constant<Msg>({ type: 'skippedClose' }),
  fc.constantFrom('h1', 'h2').map((hash): Msg => ({ type: 'commitOpen', hash })),
  fc.constant<Msg>({ type: 'commitClose' }),
  fc.constant<Msg>({ type: 'scanFailed', failure: 'f' }),
  fc
    .tuple(
      fc.constantFrom('changes' as const, 'explorer' as const, 'bookmarks' as const),
      fc.constantFrom('', ' ', 'a', 'ab'),
    )
    .map(([tab, text]): Msg => ({ type: 'query', tab, text })),
  fc
    .tuple(searchTab, fc.constantFrom('path' as const, 'content' as const))
    .map(([tab, mode]): Msg => ({ type: 'searchMode', tab, mode })),
  searchTab.map((tab): Msg => ({ type: 'grepStart', tab })),
);

// Messages that change which repos are listed, often enough to meet in one run
const visibilityMsg: fc.Arbitrary<Msg> = fc.oneof(
  path.map((p): Msg => ({ type: 'select', path: p })),
  fc
    .tuple(fc.subarray(PATHS, { minLength: 1 }), fc.boolean())
    .map(([paths, hide]): Msg => ({ type: 'hide', paths, hide })),
  fc.boolean().map((on): Msg => ({ type: 'showHidden', on })),
);

// Messages that start and end a content search, often enough to meet the answers in one run
const searchMsg: fc.Arbitrary<Msg> = fc.oneof(
  searchTab.map((tab): Msg => ({ type: 'searchMode', tab, mode: 'content' })),
  fc.tuple(searchTab, fc.constantFrom('ab', 'abc')).map(([tab, text]): Msg => ({ type: 'query', tab, text })),
  { arbitrary: searchTab.map((tab): Msg => ({ type: 'grepStart', tab })), weight: 2 },
);

// What ends a content search: an empty box, the path mode, another repo
const searchEndMsg: fc.Arbitrary<Msg> = fc.oneof(
  searchTab.map((tab): Msg => ({ type: 'query', tab, text: ' ' })),
  searchTab.map((tab): Msg => ({ type: 'searchMode', tab, mode: 'path' })),
  path.map((p): Msg => ({ type: 'select', path: p })),
);

// oxfmt-ignore
type Step =
  | { readonly kind: 'msg'; readonly msg: Msg }
  | { readonly kind: 'filesLoaded'; readonly path: string; readonly which: Which; readonly value: { readonly files: readonly ChangedFile[]; readonly total: number } }
  | { readonly kind: 'filesFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'treeLoaded'; readonly path: string; readonly which: Which }
  | { readonly kind: 'branchesLoaded'; readonly path: string; readonly which: Which }
  | { readonly kind: 'branchesFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'prLoaded'; readonly path: string; readonly which: Which }
  | { readonly kind: 'prFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'historyLoaded'; readonly which: Which }
  | { readonly kind: 'historyFailed'; readonly which: Which }
  | { readonly kind: 'treeFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'contentsLoaded'; readonly path: string; readonly which: Which }
  | { readonly kind: 'contentsFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'repoGrepLoaded'; readonly path: string; readonly which: Which }
  | { readonly kind: 'repoGrepFailed'; readonly path: string; readonly which: Which }
  | { readonly kind: 'graphLoaded'; readonly which: Which; readonly hashes: readonly string[] }
  | { readonly kind: 'graphFailed'; readonly which: Which }
  | { readonly kind: 'commitLoaded'; readonly current: boolean; readonly hash: string }
  | { readonly kind: 'commitFailed'; readonly current: boolean; readonly hash: string }
  | { readonly kind: 'grepLoaded'; readonly tab: 'explorer' | 'bookmarks'; readonly path: string; readonly which: Which }
  | { readonly kind: 'grepFailed'; readonly tab: 'explorer' | 'bookmarks'; readonly path: string; readonly which: Which };

const hash = fc.constantFrom('h1', 'h2');

// Answers to the loads of the selected repo
const loadAnswer: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ kind: fc.constant('filesLoaded' as const), path, which, value: files }),
  fc.record({ kind: fc.constant('filesFailed' as const), path, which }),
  fc.record({ kind: fc.constant('treeLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('treeFailed' as const), path, which }),
  fc.record({ kind: fc.constant('contentsLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('contentsFailed' as const), path, which }),
  fc.record({ kind: fc.constant('repoGrepLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('repoGrepFailed' as const), path, which }),
  fc.record({ kind: fc.constant('branchesLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('branchesFailed' as const), path, which }),
  fc.record({ kind: fc.constant('prLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('prFailed' as const), path, which }),
  fc.record({ kind: fc.constant('historyLoaded' as const), which }),
  fc.record({ kind: fc.constant('historyFailed' as const), which }),
  fc.record({ kind: fc.constant('graphLoaded' as const), which, hashes: fc.subarray(['h1', 'h2']) }),
  fc.record({ kind: fc.constant('graphFailed' as const), which }),
  fc.record({ kind: fc.constant('commitLoaded' as const), current: fc.boolean(), hash }),
  fc.record({ kind: fc.constant('commitFailed' as const), current: fc.boolean(), hash }),
  fc.record({ kind: fc.constant('grepLoaded' as const), tab: searchTab, path, which }),
  fc.record({ kind: fc.constant('grepFailed' as const), tab: searchTab, path, which }),
);

const step: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: plainMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 4 },
  { arbitrary: visibilityMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 2 },
  { arbitrary: searchMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 3 },
  { arbitrary: loadAnswer, weight: 6 },
);

// The reference model: the panel hands out one number per load request, across all kinds of load
type Requests = {
  readonly last: number;
  readonly files: number;
  readonly tree: number;
  readonly graph: number;
  readonly branches: number;
  readonly pr: number;
  readonly history: number;
  /** Loads numbered up to here were asked for a workspace left since. */
  readonly left: number;
  readonly contents: Readonly<Record<string, number>>;
  readonly grep: { readonly explorer: number; readonly bookmarks: number };
};

// A content search hands out a number only when it starts: whether it does is checked in checkGrep
const requested = (r: Requests, msg: Msg, started: boolean): Requests => {
  const id = r.last + 1;
  if (msg.type === 'contentsLoading') {
    const numbers = Object.fromEntries(msg.paths.map((p, i) => [p, id + i]));
    return { ...r, last: r.last + msg.paths.length, contents: { ...r.contents, ...numbers } };
  }
  if (msg.type === 'repoGrepStart') return started ? { ...r, last: r.last + msg.paths.length } : r;
  // Revoked trust forgets the load, so its answer no longer counts
  if (msg.type === 'trustRevoked') {
    const kept = Object.entries(r.contents).filter(([p]) => !msg.paths.includes(p));
    return { ...r, contents: Object.fromEntries(kept) };
  }
  if (msg.type === 'grepStart') return started ? { ...r, last: id, grep: { ...r.grep, [msg.tab]: id } } : r;
  if (msg.type === 'filesLoading') return { ...r, last: id, files: id };
  if (msg.type === 'treeLoading') return { ...r, last: id, tree: id };
  if (msg.type === 'graphLoading') return { ...r, last: id, graph: id };
  if (msg.type === 'branchesLoading') return { ...r, last: id, branches: id };
  if (msg.type === 'prLoading') return { ...r, last: id, pr: id };
  if (msg.type === 'historyOpen') return { ...r, last: id, history: id };
  return r;
};

const loadNumber = (latest: number, w: Which) => (w === 'latest' ? latest : w === 'previous' ? latest - 1 : 1000);

const toMsg = (s: PanelState, r: Requests, st: Step): Msg => {
  switch (st.kind) {
    case 'msg':
      return st.msg;
    case 'filesLoaded':
      return { type: 'filesLoaded', path: st.path, load: loadNumber(r.files, st.which), value: st.value };
    case 'filesFailed':
      return { type: 'filesFailed', path: st.path, load: loadNumber(r.files, st.which), failure: 'f', message: 'm' };
    case 'contentsLoaded':
      return {
        type: 'contentsLoaded',
        path: st.path,
        load: loadNumber(r.contents[st.path] ?? 1000, st.which),
        value: { files: [...FILES], tree: { paths: [], dirs: [], total: 0 } },
      };
    case 'contentsFailed':
      return {
        type: 'contentsFailed',
        path: st.path,
        load: loadNumber(r.contents[st.path] ?? 1000, st.which),
        failure: 'f',
        message: 'm',
      };
    case 'repoGrepLoaded':
      return {
        type: 'repoGrepLoaded',
        path: st.path,
        load: loadNumber(s.repoGreps[st.path]?.load ?? 1000, st.which),
        value: { files: [], truncated: false },
      };
    case 'repoGrepFailed':
      return {
        type: 'repoGrepFailed',
        path: st.path,
        load: loadNumber(s.repoGreps[st.path]?.load ?? 1000, st.which),
        message: 'm',
      };
    case 'treeLoaded':
      return {
        type: 'treeLoaded',
        path: st.path,
        load: loadNumber(r.tree, st.which),
        value: { paths: [], dirs: [], total: 0 },
      };
    case 'treeFailed':
      return { type: 'treeFailed', path: st.path, load: loadNumber(r.tree, st.which), failure: 'f', message: 'm' };
    case 'branchesLoaded':
      return { type: 'branchesLoaded', path: st.path, load: loadNumber(r.branches, st.which), branches: [] };
    case 'branchesFailed':
      return {
        type: 'branchesFailed',
        path: st.path,
        load: loadNumber(r.branches, st.which),
        failure: 'f',
        message: 'm',
      };
    case 'prLoaded':
      return {
        type: 'prLoaded',
        path: st.path,
        load: loadNumber(r.pr, st.which),
        outcome: { ok: false, reason: 'no-pull-request', error: '' },
      };
    case 'prFailed':
      return { type: 'prFailed', path: st.path, load: loadNumber(r.pr, st.which), failure: 'f', message: 'm' };
    case 'historyLoaded':
      return {
        type: 'historyLoaded',
        load: loadNumber(r.history, st.which),
        commits: [],
        truncated: false,
        notice: 'n',
      };
    case 'historyFailed':
      return { type: 'historyFailed', load: loadNumber(r.history, st.which), notice: 'n' };
    case 'graphLoaded':
      return {
        type: 'graphLoaded',
        load: loadNumber(r.graph, st.which),
        page: {
          commits: st.hashes.map((h) => ({ hash: h, parents: [], refs: [], author: 'a', at: 0, subject: h })),
          hasMore: false,
        },
      };
    case 'graphFailed':
      return { type: 'graphFailed', load: loadNumber(r.graph, st.which), notice: 'n' };
    case 'grepLoaded':
      return {
        type: 'grepLoaded',
        tab: st.tab,
        path: st.path,
        load: loadNumber(r.grep[st.tab], st.which),
        value: { files: [], truncated: false },
      };
    case 'grepFailed':
      return {
        type: 'grepFailed',
        tab: st.tab,
        path: st.path,
        load: loadNumber(r.grep[st.tab], st.which),
        message: 'm',
      };
    case 'commitLoaded':
      return {
        type: 'commitLoaded',
        session: st.current ? (s.graph?.session ?? -1) : -1,
        hash: st.hash,
        detail: { body: '', files: [] },
      };
    case 'commitFailed':
      return {
        type: 'commitFailed',
        session: st.current ? (s.graph?.session ?? -1) : -1,
        hash: st.hash,
        error: 'e',
      };
  }
};

const checkInvariants = (s: PanelState) => {
  for (const tab of ['explorer', 'bookmarks'] as const) {
    const g = s.grep[tab];
    if (g === undefined) continue;
    assert.equal(s.searchMode[tab], 'content', 'a content search in path mode');
    assert.ok(s.selected !== undefined && isSearchable(g.query), 'a content search without a repo or a query');
    assert.ok(s.query[tab].trim() !== '', 'a content search with an empty box');
  }
  assert.ok(s.discard === undefined || s.discardDir === undefined, 'a file and a folder discard both asked');
  assert.ok(
    s.showHidden || s.selected === undefined || !s.hidden.has(s.selected),
    'the selected repo is hidden from the list',
  );
};

// An answer is applied only when it is for the selected repo and the latest request of its kind
const checkAnswer = (prev: PanelState, next: PanelState, r: Requests, msg: Msg) => {
  const current = (load: number, latest: number) => load === latest && latest > r.left;
  if (msg.type === 'filesLoaded') {
    if (msg.path === prev.selected && current(msg.load, r.files))
      assert.deepEqual(next.files, { type: 'ready', value: msg.value });
    else assert.equal(next, prev);
  }
  if (msg.type === 'filesFailed' && (msg.path !== prev.selected || !current(msg.load, r.files)))
    assert.equal(next, prev);
  if (msg.type === 'treeLoaded' && (msg.path !== prev.selected || !current(msg.load, r.tree))) assert.equal(next, prev);
  if (msg.type === 'contentsLoaded' || msg.type === 'contentsFailed') {
    if (msg.load !== r.contents[msg.path]) assert.equal(next, prev);
    else assert.notEqual(next.repoContents[msg.path]?.contents.type, 'loading');
  }
  if (msg.type === 'repoGrepLoaded' || msg.type === 'repoGrepFailed') {
    if (msg.load !== prev.repoGreps[msg.path]?.load) assert.equal(next, prev);
  }
  if (msg.type === 'repoGrepStart') {
    const q = prev.allBookmarksQuery.trim();
    const starts = prev.allBookmarksSearchMode === 'content' && isSearchable(q);
    if (starts) assert.deepEqual(Object.keys(next.repoGreps), [...msg.paths]);
    else assert.equal(next, prev);
  }
  if (msg.type === 'branchesLoaded') {
    if (msg.path === prev.selected && current(msg.load, r.branches))
      assert.deepEqual(next.branches, { type: 'ready', value: msg.branches });
    else assert.equal(next, prev);
  }
  if (msg.type === 'branchesFailed' && (msg.path !== prev.selected || !current(msg.load, r.branches)))
    assert.equal(next, prev);
  if (msg.type === 'prLoaded') {
    if (msg.path === prev.selected && current(msg.load, r.pr))
      assert.deepEqual(next.pr, { type: 'ready', value: msg.outcome });
    else assert.equal(next, prev);
  }
  if (msg.type === 'prFailed' && (msg.path !== prev.selected || !current(msg.load, r.pr))) assert.equal(next, prev);
  if (msg.type === 'historyLoaded' || msg.type === 'historyFailed') {
    if (prev.hist === undefined || !current(msg.load, r.history)) assert.equal(next, prev);
    else assert.equal(next.hist?.notice, msg.notice);
  }
  if (msg.type === 'graphLoaded' || msg.type === 'graphFailed') {
    if (prev.graph === undefined || !current(msg.load, r.graph)) assert.equal(next, prev);
    else assert.equal(next.graph?.loading, false);
  }
  if (msg.type === 'commitLoaded' && prev.graph?.session !== msg.session) assert.equal(next, prev);
  if (msg.type === 'grepLoaded' || msg.type === 'grepFailed') {
    if (msg.path !== prev.selected || !current(msg.load, r.grep[msg.tab]) || prev.grep[msg.tab] === undefined)
      assert.equal(next, prev);
    else if (msg.type === 'grepLoaded')
      assert.deepEqual(next.grep[msg.tab]?.result, { type: 'ready', value: msg.value });
  }
  if (msg.type === 'grepStart') {
    const started = next !== prev;
    const q = prev.query[msg.tab].trim();
    assert.equal(started, prev.selected !== undefined && prev.searchMode[msg.tab] === 'content' && isSearchable(q));
    if (started) assert.deepEqual([next.grep[msg.tab]?.query, next.grep[msg.tab]?.load], [q, prev.lastId + 1]);
  }
  if (msg.type === 'repoRead')
    assert.deepEqual(next, { ...prev, repos: prev.repos.map((x) => (x.path === msg.repo.path ? msg.repo : x)) });
  if (msg.type === 'select') {
    assert.equal(next.selected, msg.path);
    assert.deepEqual([next.files, next.tree, next.branches, next.pr], [LOADING, LOADING, LOADING, LOADING]);
    assert.deepEqual([next.graph, next.hist, next.selFile, next.discard], [undefined, undefined, undefined, undefined]);
  }
};

// The list shows no hidden repo unless hidden repos are shown, so none can be picked
const reachable = (s: PanelState, msg: Msg) =>
  !(msg.type === 'select' && msg.path !== undefined && !s.showHidden && s.hidden.has(msg.path));

type Check = (prev: PanelState, next: PanelState, r: Requests, msg: Msg) => void;

type Run = { readonly s: PanelState; readonly r: Requests };

const START: Run = {
  s: initialState,
  r: {
    last: 0,
    files: 0,
    tree: 0,
    graph: 0,
    branches: 0,
    pr: 0,
    history: 0,
    left: -1,
    contents: {},
    grep: { explorer: 0, bookmarks: 0 },
  },
};

// Leaving a known workspace, or bringing a remembered one back, drops what was asked before
const leaves = (prev: PanelState, next: PanelState, msg: Msg) =>
  (msg.type === 'scanned' || msg.type === 'switched') &&
  next.workspaceId !== prev.workspaceId &&
  (prev.workspaceId !== undefined || (next.workspaceId !== undefined && prev.workspaces.has(next.workspaceId)));

const replay = (steps: readonly Step[], check: Check = () => {}, from: Run = START): Run =>
  steps.reduce(({ s, r }, st) => {
    const msg = toMsg(s, r, st);
    if (!reachable(s, msg)) return { s, r };
    const next = update(s, msg);
    check(s, next, r, msg);
    const started = (msg.type === 'grepStart' || msg.type === 'repoGrepStart') && next !== s;
    const after = requested(r, msg, started);
    return { s: next, r: leaves(s, next, msg) ? { ...after, last: after.last + 1, left: after.last + 1 } : after };
  }, from);

const steps = fc.array(step, { maxLength: 40, size: 'large' });

const scanOfC = (workspaceId: string | undefined): Msg => ({
  type: 'scanned',
  scan: {
    root: '/w',
    source: '',
    workspacePath: '/w',
    workspaceId,
    blocked: '',
    repos: [repo('/w/c')],
    skipped: [],
    tookMs: 1,
  },
});

test('invariant: model-state-invariants-and-latest-answer-only: update: invariants hold, and only answers to the latest request for the selected repo apply', () => {
  fc.assert(
    fc.property(steps, (list) => {
      replay(list, (prev, next, r, msg) => {
        checkAnswer(prev, next, r, msg);
        checkInvariants(next);
      });
    }),
    {
      numRuns: 300,
      examples: [
        [
          [
            { kind: 'msg', msg: { type: 'select', path: '/w/c' } },
            { kind: 'msg', msg: scanOfC('a') },
            { kind: 'msg', msg: { type: 'filesLoading' } },
            { kind: 'msg', msg: scanOfC(undefined) },
            { kind: 'filesLoaded', path: '/w/c', which: 'latest', value: { files: [], total: 0 } },
          ],
        ],
        [
          [
            { kind: 'msg', msg: { type: 'showHidden', on: true } },
            { kind: 'msg', msg: { type: 'hide', paths: ['/w/a'], hide: true } },
            { kind: 'msg', msg: { type: 'select', path: '/w/a' } },
            { kind: 'msg', msg: { type: 'showHidden', on: false } },
          ],
        ],
      ],
    },
  );
});

test('invariant: model-content-search-follows-box: update: a content search follows the box, and only the latest answer for the selected repo applies', () => {
  const searchStep: fc.Arbitrary<Step> = fc.oneof(
    { arbitrary: searchMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 4 },
    searchEndMsg.map((msg): Step => ({ kind: 'msg', msg })),
    fc.record({ kind: fc.constant('grepLoaded' as const), tab: searchTab, path, which }),
    fc.record({ kind: fc.constant('grepFailed' as const), tab: searchTab, path, which }),
  );
  fc.assert(
    fc.property(fc.array(searchStep, { maxLength: 30 }), (list) => {
      const ready: Msg[] = [
        { type: 'select', path: '/w/a' },
        ...(['explorer', 'bookmarks'] as const).flatMap((tab): Msg[] => [
          { type: 'searchMode', tab, mode: 'content' },
          { type: 'query', tab, text: 'ab' },
        ]),
      ];
      const start = ready.map((msg): Step => ({ kind: 'msg', msg }));
      replay([...start, ...list], (prev, next, r, msg) => {
        checkAnswer(prev, next, r, msg);
        checkInvariants(next);
      });
    }),
    { numRuns: 300 },
  );
});

test('invariant: model-single-repo-reread-equals-rescan: update: reading one repo again ends where a rescan that finds only that repo changed ends', () => {
  fc.assert(
    fc.property(steps, readRepo, (list, read) => {
      const { s } = replay(list);
      // The panel selects only listed repos; a selection without a scan is not a state it reaches
      fc.pre(s.selected === undefined || s.repos.some((x) => x.path === s.selected));
      const { root, source, workspacePath, workspaceId, blocked, skipped, tookMs } = s;
      const repos = s.repos.map((x) => (x.path === read.path ? read : x));
      const rescanned = update(s, {
        type: 'scanned',
        scan: { root, source, workspacePath, workspaceId, blocked, repos, skipped, tookMs },
      });
      assert.deepEqual({ ...update(s, { type: 'repoRead', repo: read }), failure: undefined }, rescanned);
    }),
    { numRuns: 300 },
  );
});

// The data each response reads; only responses about different data may arrive in either order
const DATA: Partial<Record<Msg['type'], string>> = {
  filesLoaded: 'files',
  filesFailed: 'files',
  treeLoaded: 'tree',
  treeFailed: 'tree',
  branchesLoaded: 'branches',
  branchesFailed: 'branches',
  prLoaded: 'pr',
  prFailed: 'pr',
  historyLoaded: 'history',
  historyFailed: 'history',
  graphLoaded: 'graph',
  graphFailed: 'graph',
  commitLoaded: 'commit',
  commitFailed: 'commit',
  scanned: 'repos',
  scanFailed: 'repos',
  grepLoaded: 'grep',
  grepFailed: 'grep',
  repoRead: 'repos',
};

const dataOf = (st: Step) => DATA[st.kind === 'msg' ? st.msg.type : st.kind];

const response: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: loadAnswer, weight: 6 },
  plainMsg
    .filter((msg) => msg.type === 'scanned' || msg.type === 'scanFailed' || msg.type === 'repoRead')
    .map((msg): Step => ({ kind: 'msg', msg })),
);

// Random answers rarely match the selected repo and the latest request, so most are pointed at them
const aimed = fc.oneof({ arbitrary: fc.constant(true), weight: 4 }, { arbitrary: fc.constant(false), weight: 1 });
const answer = fc.record({ st: response, aimed });
type Answer = { readonly st: Step; readonly aimed: boolean };

const aim = (s: PanelState, { st, aimed: on }: Answer): Step => {
  if (!on || st.kind === 'msg') return st;
  if (st.kind === 'commitLoaded' || st.kind === 'commitFailed')
    return { ...st, current: true, hash: s.graph?.commit?.hash ?? st.hash };
  if ('path' in st) return { ...st, which: 'latest', path: s.selected ?? st.path };
  return { ...st, which: 'latest' };
};

const asStep = (msg: Msg): Step => ({ kind: 'msg', msg });
const loadings: readonly Msg[] = [
  { type: 'filesLoading' },
  { type: 'treeLoading' },
  { type: 'branchesLoading' },
  { type: 'prLoading' },
  { type: 'graphLoading', limit: 300, branch: '' },
];

// A state with every view of a repo open: some already loaded, and some of those loading again
const openState = fc
  .record({
    before: steps,
    selected: path,
    opened: hash,
    first: fc.array(answer, { maxLength: 8, size: 'max' }),
    again: fc.subarray([...loadings]),
    after: fc.array(step, { maxLength: 5 }),
  })
  .map(({ before, selected, opened, first, again, after }) => {
    const open: readonly Msg[] = [
      { type: 'select', path: selected },
      ...loadings,
      { type: 'historyOpen', file: 'a', notice: '' },
      { type: 'commitOpen', hash: opened },
    ];
    const run = replay([...before, ...open.map(asStep)]);
    const answered = replay(
      first.map((a) => aim(run.s, a)),
      undefined,
      run,
    );
    return replay([...again.map(asStep), ...after], undefined, answered);
  });

test('invariant: model-responses-commute: update: responses about different data give the same state in either order', () => {
  fc.assert(
    fc.property(
      openState,
      fc.tuple(answer, answer).filter(([a, b]) => dataOf(a.st) !== dataOf(b.st)),
      ({ s, r }, [a, b]) => {
        const x = toMsg(s, r, aim(s, a));
        const y = toMsg(s, r, aim(s, b));
        // The banner holds one message, so the response that arrives last decides it.
        // What is remembered of a workspace being left holds the responses that arrived before the switch.
        const apply = (first: Msg, second: Msg) => ({
          ...update(update(s, first), second),
          failure: undefined,
          workspaces: undefined,
        });
        assert.deepEqual(apply(x, y), apply(y, x));
      },
    ),
    { numRuns: 1000 },
  );
});

// What a user can do between two switches of workspace
const inPanel = fc.array(
  fc.oneof(
    path.map((p): Msg => ({ type: 'select', path: p })),
    fc.constantFrom(...TABS).map((tab): Msg => ({ type: 'pref', values: { tab } })),
    fc
      .record({ key: fc.constantFrom('repos', 'repo', 'commit'), closed: fc.boolean() })
      .map((v): Msg => ({ type: 'section', ...v })),
    fc.string().map((text): Msg => ({ type: 'query', tab: 'explorer', text })),
  ),
  { maxLength: 8 },
);

const inWorkspace = (workspaceId: string): Msg => ({
  type: 'scanned',
  scan: {
    root: '/w',
    source: '',
    workspacePath: '/w',
    workspaceId,
    blocked: '',
    repos: PATHS.map(repo),
    skipped: [],
    tookMs: 1,
  },
});

const remembered = ({ selected, tab, closed, query }: PanelState) => ({ selected, tab, closed, query });

test('invariant: model-workspace-round-trip: update: going back to a workspace shows what was left there', () => {
  fc.assert(
    fc.property(inPanel, inPanel, (inA, inB) => {
      const a = [inWorkspace('a'), ...inA].reduce(update, initialState);
      const back = [inWorkspace('b'), ...inB, inWorkspace('a')].reduce(update, a);
      assert.deepEqual(remembered(back), remembered(a));
    }),
  );
});

test('invariant: model-workspace-cached-switch: update: a workspace shown before its scan ends where the scan alone ends', () => {
  fc.assert(
    fc.property(inPanel, inPanel, (inA, inB) => {
      const b = [inWorkspace('a'), ...inA, inWorkspace('b'), ...inB].reduce(update, initialState);
      const scanned = update(b, inWorkspace('a'));
      const shown = update(b, { type: 'switched', workspaceId: 'a', left: { scroll: 0, reposScroll: 0 } });
      assert.equal(shown.workspaceId, 'a');
      assert.deepEqual(remembered(shown), remembered(scanned));
      assert.deepEqual(remembered(update(shown, inWorkspace('a'))), remembered(scanned));
    }),
  );
});
