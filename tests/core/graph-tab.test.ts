import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { Branch, GraphCommit, ReadableRepo } from '../../src/protocol/protocol';

import { emptyGraph, type GraphData } from '../../src/core/graph/state';
import { graphFilter, graphTabView, switchTarget, type GraphTabInput } from '../../src/core/panel/graph-tab';
import { LOADING } from '../../src/core/remote';

const repo = (over: Partial<ReadableRepo> = {}): ReadableRepo => ({
  name: 'app',
  path: '/w/app',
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
  ...over,
});

const commit = (hash: string, parents: string[] = []): GraphCommit => ({
  hash,
  author: 'a',
  at: 0,
  subject: `s-${hash}`,
  parents,
  refs: [],
});

const branch = (name: string, over: Partial<Branch> = {}): Branch => ({
  name,
  remote: false,
  current: false,
  track: '',
  ...over,
});

const graph = (over: Partial<GraphData> = {}): GraphData => ({
  ...emptyGraph(300, ''),
  loading: false,
  head: 'c2',
  commits: [commit('c2', ['c1']), commit('c1')],
  ...over,
});

const input = (over: Partial<GraphTabInput> = {}): GraphTabInput => ({
  graph: graph(),
  repo: repo(),
  branches: [],
  remotes: false,
  ...over,
});

const ready = (over: Partial<GraphTabInput> = {}) => {
  const view = graphTabView(input(over));
  assert.equal(view.type, 'ready');
  return view.type === 'ready' ? view : assert.fail('not ready');
};

test('before the first load the tab shows the loading state', () => {
  assert.deepEqual(graphTabView(input({ graph: undefined })), { type: 'loading' });
});

test('the branch choices are all, the current branch, then the local branches only', () => {
  const view = ready({
    branches: [branch('main', { current: true }), branch('origin/main', { remote: true }), branch('dev')],
  });
  assert.deepEqual(view.branches, [
    { value: '', selected: true, label: { type: 'all' } },
    { value: 'HEAD', selected: false, label: { type: 'current', branch: { type: 'named', name: 'main' } } },
    { value: 'main', selected: false, label: { type: 'named', name: 'main' } },
    { value: 'dev', selected: false, label: { type: 'named', name: 'dev' } },
  ]);
});

test('the chosen branch is the only one selected', () => {
  const selected = (branchName: string) =>
    ready({ graph: graph({ branch: branchName }), branches: [branch('dev')] })
      .branches.filter((o) => o.selected)
      .map((o) => o.value);
  assert.deepEqual(selected(''), ['']);
  assert.deepEqual(selected('HEAD'), ['HEAD']);
  assert.deepEqual(selected('dev'), ['dev']);
});

test('on a detached HEAD the current-branch choice says so', () => {
  const view = ready({ repo: repo({ detached: true }) });
  assert.deepEqual(view.branches[1]?.label, { type: 'current', branch: { type: 'detached' } });
});

test('changes in the working tree add an uncommitted line first, with the number of files', () => {
  const view = ready({ repo: repo({ staged: 1, unstaged: 2, untracked: 3, conflicts: 1 }) });
  assert.deepEqual(view.lines[0], { type: 'uncommitted', files: 7 });
  assert.equal(view.lines.length, 3);
  assert.equal(view.layout.rows.length, 3);
});

test('no uncommitted line for a clean repo, another branch, or an unknown HEAD', () => {
  const dirty = repo({ unstaged: 1 });
  const lines = (over: Partial<GraphTabInput>) => ready(over).lines.length;
  assert.equal(lines({ repo: repo() }), 2);
  assert.equal(lines({ repo: dirty, graph: graph({ branch: 'dev' }) }), 2);
  assert.equal(lines({ repo: dirty, graph: graph({ head: undefined }) }), 2);
  assert.equal(lines({ repo: dirty, graph: graph({ branch: 'HEAD' }) }), 3);
});

test('the commit that is open is the current line', () => {
  const open = { hash: 'c1', detail: LOADING, fileSel: undefined };
  const view = ready({ graph: graph({ commit: open }) });
  assert.deepEqual(
    view.lines.map((l) => l.type === 'commit' && l.current),
    [false, true],
  );
});

test('an empty notice is no notice, and the rest of the graph state is carried over', () => {
  assert.equal(ready().notice, undefined);
  const view = ready({
    graph: graph({ notice: 'too long', hasMore: true, loading: true, limit: 600, branch: 'dev' }),
    remotes: true,
  });
  assert.equal(view.notice, 'too long');
  assert.equal(view.hasMore, true);
  assert.equal(view.loading, true);
  assert.equal(view.limit, 600);
  assert.equal(view.remotes, true);
  assert.equal(view.scrollKey, 'graph:/w/app:dev');
});

test('graphTabView: a shown branch that is not a local branch is added to the choices and selected', () => {
  const { branches: options } = ready({ graph: graph({ branch: 'refs/remotes/origin/main' }) });
  assert.deepEqual(options.at(-1), {
    value: 'refs/remotes/origin/main',
    selected: true,
    label: { type: 'named', name: 'origin/main' },
  });
});

test('graphFilter: a remote branch is named by its full ref, a local one by its name', () => {
  assert.equal(graphFilter(branch('main')), 'main');
  assert.equal(graphFilter(branch('origin/main', { remote: true })), 'refs/remotes/origin/main');
});

test('switchTarget: a label leads to the branch of its kind, except the current one and tags', () => {
  const branches = [branch('main'), branch('dev', { current: true }), branch('origin/main', { remote: true })];
  assert.equal(switchTarget({ name: 'main', kind: 'head' }, branches), branches[0]);
  assert.equal(switchTarget({ name: 'origin/main', kind: 'remote' }, branches), branches[2]);
  assert.equal(switchTarget({ name: 'dev', kind: 'head', current: true }, branches), undefined);
  assert.equal(switchTarget({ name: 'main', kind: 'tag' }, branches), undefined);
  assert.equal(switchTarget({ name: 'refs/stash', kind: 'head' }, branches), undefined);
});
