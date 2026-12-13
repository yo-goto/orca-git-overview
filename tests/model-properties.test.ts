import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ChangedFile, ReadableRepo, RepoStatus } from '../protocol/protocol';

import { isSearchable } from '../core/git/grep';
import { initialState, update, type Msg, type PanelState } from '../core/panel/model';
import { LOADING } from '../core/remote';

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
});

const FILES: readonly ChangedFile[] = [
  { path: 'a', code: 'M', group: 'unstaged' },
  { path: 'a', code: 'A', group: 'staged' },
  { path: 'b', code: '?', group: 'untracked' },
];

const path = fc.constantFrom(...PATHS);
const searchTab = fc.constantFrom('explorer' as const, 'bookmarks' as const);
const fileSel = fc.constantFrom(...FILES).map(({ path: p, group }) => ({ path: p, group }));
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
  readRepo.map((r): Msg => ({ type: 'repoRead', repo: r })),
  fc.subarray(PATHS, { minLength: 1 }).map((paths): Msg => ({
    type: 'scanned',
    scan: { root: '/w', source: '', workspacePath: '/w', blocked: '', repos: paths.map(repo), skipped: [], tookMs: 1 },
  })),
  fc.option(path, { nil: undefined }).map((p): Msg => ({ type: 'select', path: p })),
  fc.constant<Msg>({ type: 'filesLoading' }),
  fc.constant<Msg>({ type: 'treeLoading' }),
  fc.constant<Msg>({ type: 'branchesLoading' }),
  fc.constantFrom('a', 'b').map((file): Msg => ({ type: 'historyOpen', file, note: '' })),
  fc.constant<Msg>({ type: 'historyClose' }),
  fc.constant<Msg>({ type: 'graphLoading', limit: 300, branch: '' }),
  fc.tuple(fc.subarray(PATHS), fc.boolean()).map(([paths, hide]): Msg => ({ type: 'hide', paths, hide })),
  fc.boolean().map((on): Msg => ({ type: 'showHidden', on })),
  fileSel.map((file): Msg => ({ type: 'selectFile', file })),
  fileSel.map((file): Msg => ({ type: 'discardAsk', file })),
  fc.constantFrom('a', 'b').map((key): Msg => ({ type: 'discardAskDir', key, section: 'changes' })),
  fc.constant<Msg>({ type: 'discardClear' }),
  fc.constant<Msg>({ type: 'skippedOpen' }),
  fc.constant<Msg>({ type: 'skippedClose' }),
  fc.constantFrom('h1', 'h2').map((hash): Msg => ({ type: 'commitOpen', hash })),
  fc.constant<Msg>({ type: 'commitClose' }),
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
  | { readonly kind: 'historyLoaded'; readonly which: Which }
  | { readonly kind: 'historyFailed'; readonly which: Which }
  | { readonly kind: 'graphLoaded'; readonly which: Which }
  | { readonly kind: 'graphFailed'; readonly which: Which }
  | { readonly kind: 'commitLoaded'; readonly current: boolean; readonly hash: string }
  | { readonly kind: 'grepLoaded'; readonly tab: 'explorer' | 'bookmarks'; readonly path: string; readonly which: Which }
  | { readonly kind: 'grepFailed'; readonly tab: 'explorer' | 'bookmarks'; readonly path: string; readonly which: Which };

const step: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: plainMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 4 },
  { arbitrary: visibilityMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 2 },
  { arbitrary: searchMsg.map((msg): Step => ({ kind: 'msg', msg })), weight: 3 },
  fc.record({ kind: fc.constant('filesLoaded' as const), path, which, value: files }),
  fc.record({ kind: fc.constant('filesFailed' as const), path, which }),
  fc.record({ kind: fc.constant('treeLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('branchesLoaded' as const), path, which }),
  fc.record({ kind: fc.constant('branchesFailed' as const), path, which }),
  fc.record({ kind: fc.constant('historyLoaded' as const), which }),
  fc.record({ kind: fc.constant('historyFailed' as const), which }),
  fc.record({ kind: fc.constant('graphLoaded' as const), which }),
  fc.record({ kind: fc.constant('graphFailed' as const), which }),
  fc.record({ kind: fc.constant('commitLoaded' as const), current: fc.boolean(), hash: fc.constantFrom('h1', 'h2') }),
  fc.record({ kind: fc.constant('grepLoaded' as const), tab: searchTab, path, which }),
  fc.record({ kind: fc.constant('grepFailed' as const), tab: searchTab, path, which }),
);

// The reference model: the panel hands out one number per load request, across all kinds of load
type Requests = {
  readonly last: number;
  readonly files: number;
  readonly tree: number;
  readonly graph: number;
  readonly branches: number;
  readonly history: number;
  readonly grep: { readonly explorer: number; readonly bookmarks: number };
};

// A content search hands out a number only when it starts: whether it does is checked in checkGrep
const requested = (r: Requests, msg: Msg, started: boolean): Requests => {
  const id = r.last + 1;
  if (msg.type === 'grepStart') return started ? { ...r, last: id, grep: { ...r.grep, [msg.tab]: id } } : r;
  if (msg.type === 'filesLoading') return { ...r, last: id, files: id };
  if (msg.type === 'treeLoading') return { ...r, last: id, tree: id };
  if (msg.type === 'graphLoading') return { ...r, last: id, graph: id };
  if (msg.type === 'branchesLoading') return { ...r, last: id, branches: id };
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
    case 'treeLoaded':
      return {
        type: 'treeLoaded',
        path: st.path,
        load: loadNumber(r.tree, st.which),
        value: { paths: [], dirs: [], total: 0 },
      };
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
    case 'historyLoaded':
      return {
        type: 'historyLoaded',
        load: loadNumber(r.history, st.which),
        commits: [],
        truncated: false,
        note: 'n',
      };
    case 'historyFailed':
      return { type: 'historyFailed', load: loadNumber(r.history, st.which), note: 'n' };
    case 'graphLoaded':
      return {
        type: 'graphLoaded',
        load: loadNumber(r.graph, st.which),
        page: { commits: [], hasMore: false },
      };
    case 'graphFailed':
      return { type: 'graphFailed', load: loadNumber(r.graph, st.which), note: 'n' };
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
  if (msg.type === 'filesLoaded') {
    if (msg.path === prev.selected && msg.load === r.files)
      assert.deepEqual(next.files, { type: 'ready', value: msg.value });
    else assert.equal(next, prev);
  }
  if (msg.type === 'filesFailed' && (msg.path !== prev.selected || msg.load !== r.files)) assert.equal(next, prev);
  if (msg.type === 'treeLoaded' && (msg.path !== prev.selected || msg.load !== r.tree)) assert.equal(next, prev);
  if (msg.type === 'branchesLoaded') {
    if (msg.path === prev.selected && msg.load === r.branches)
      assert.deepEqual(next.branches, { type: 'ready', value: msg.branches });
    else assert.equal(next, prev);
  }
  if (msg.type === 'branchesFailed' && (msg.path !== prev.selected || msg.load !== r.branches))
    assert.equal(next, prev);
  if (msg.type === 'historyLoaded' || msg.type === 'historyFailed') {
    if (prev.hist === undefined || msg.load !== r.history) assert.equal(next, prev);
    else assert.equal(next.hist?.note, msg.note);
  }
  if (msg.type === 'graphLoaded' || msg.type === 'graphFailed') {
    if (prev.graph === undefined || msg.load !== r.graph) assert.equal(next, prev);
    else assert.equal(next.graph?.loading, false);
  }
  if (msg.type === 'commitLoaded' && prev.graph?.session !== msg.session) assert.equal(next, prev);
  if (msg.type === 'grepLoaded' || msg.type === 'grepFailed') {
    if (msg.path !== prev.selected || msg.load !== r.grep[msg.tab] || prev.grep[msg.tab] === undefined)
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
    assert.deepEqual([next.files, next.tree, next.branches], [LOADING, LOADING, LOADING]);
    assert.deepEqual([next.graph, next.hist, next.selFile, next.discard], [undefined, undefined, undefined, undefined]);
  }
};

// The list shows no hidden repo unless hidden repos are shown, so none can be picked
const reachable = (s: PanelState, msg: Msg) =>
  !(msg.type === 'select' && msg.path !== undefined && !s.showHidden && s.hidden.has(msg.path));

type Check = (prev: PanelState, next: PanelState, r: Requests, msg: Msg) => void;

const replay = (steps: readonly Step[], check: Check = () => {}): PanelState =>
  steps.reduce(
    ({ s, r }, st) => {
      const msg = toMsg(s, r, st);
      if (!reachable(s, msg)) return { s, r };
      const next = update(s, msg);
      check(s, next, r, msg);
      return { s: next, r: requested(r, msg, msg.type === 'grepStart' && next !== s) };
    },
    {
      s: initialState,
      r: { last: 0, files: 0, tree: 0, graph: 0, branches: 0, history: 0, grep: { explorer: 0, bookmarks: 0 } },
    },
  ).s;

const steps = fc.array(step, { maxLength: 40, size: 'large' });

test('update: invariants hold, and only answers to the latest request for the selected repo apply', () => {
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

test('update: a content search follows the box, and only the latest answer for the selected repo applies', () => {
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

test('update: reading one repo again ends where a rescan that finds only that repo changed ends', () => {
  fc.assert(
    fc.property(steps, readRepo, (list, read) => {
      const s = replay(list);
      // The panel selects only listed repos; a selection without a scan is not a state it reaches
      fc.pre(s.selected === undefined || s.repos.some((x) => x.path === s.selected));
      const { root, source, workspacePath, blocked, skipped, tookMs } = s;
      const repos = s.repos.map((x) => (x.path === read.path ? read : x));
      const rescanned = update(s, {
        type: 'scanned',
        scan: { root, source, workspacePath, blocked, repos, skipped, tookMs },
      });
      assert.deepEqual({ ...update(s, { type: 'repoRead', repo: read }), failure: undefined }, rescanned);
    }),
    { numRuns: 300 },
  );
});
