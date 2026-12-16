import assert from 'node:assert/strict';
import { test } from 'vitest';

import { initialState, update, type Msg, type PanelState } from '../../src/core/panel/model';
import { putWorkspace, WORKSPACE_LIMIT, type Workspaces } from '../../src/core/panel/workspace-state';

const state = { view: { selected: undefined, tab: 'changes', scroll: 0, reposScroll: 0, closed: [] } } as const;

test('workspaces: the one left longest ago is forgotten past the limit', () => {
  let all: Workspaces = new Map();
  for (let i = 0; i < WORKSPACE_LIMIT; i++) all = putWorkspace(all, `w${i}`, state);
  all = putWorkspace(putWorkspace(all, 'w0', state), 'new', state);
  assert.equal(all.size, WORKSPACE_LIMIT);
  assert.equal(all.has('w0'), true);
  assert.equal(all.has('w1'), false);
});

const repo = { name: 'a', path: '/w/a', error: 'e' };
const scan = (workspaceId: string | undefined): Msg => ({
  type: 'scanned',
  scan: {
    root: '/w',
    source: '',
    workspacePath: '/w',
    workspaceId,
    blocked: '',
    repos: [repo],
    skipped: [],
    tookMs: 1,
  },
});
const run = (from: PanelState, ...messages: readonly Msg[]): PanelState => messages.reduce(update, from);

test('workspaces: an answer asked before the switch does not fill the pane of the same repo', () => {
  const asked = run(initialState, scan('a'), { type: 'select', path: repo.path }, { type: 'treeLoading' });
  const next = run(asked, scan('b'), {
    type: 'treeLoaded',
    path: repo.path,
    load: asked.treeLoad,
    value: { paths: ['old'], dirs: [], total: 1 },
  });
  assert.equal(next.selected, repo.path);
  assert.equal(next.tree.type, 'loading');
});

test('workspaces: an unrecognized workspace changes nothing that is remembered', () => {
  const inA = run(initialState, scan('a'), { type: 'select', path: repo.path });
  const unknown = run(inA, scan(undefined), { type: 'select', path: undefined });
  const saved = run(unknown, { type: 'workspaceSaved', scroll: { scroll: 0, reposScroll: 0 } });
  assert.equal(run(saved, scan('a')).selected, repo.path);
});

test('workspaces: a new panel does not select the stored repo if it is hidden', () => {
  const started: PanelState = { ...initialState, selected: repo.path, hidden: new Set([repo.path]), restoreScroll: 9 };
  const next = run(started, scan('a'));
  assert.equal(next.selected, undefined);
  assert.equal(next.restoreScroll, undefined);
});

test('workspaces: revoking trust forgets what was read of the workspaces left', () => {
  const inB = run(initialState, scan('a'), scan('b'), { type: 'trustRevoked', paths: [repo.path] });
  const next = run(inB, { type: 'switched', workspaceId: 'a', left: { scroll: 0, reposScroll: 0 } });
  assert.equal(next.workspaceId, 'b');
  assert.deepEqual(next.repos, []);
});
