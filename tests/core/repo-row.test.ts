import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo, UnreadableRepo } from '../../src/protocol/protocol';

import { repoRowView, type RepoRowContext } from '../../src/core/panel/repo-row';

const repo = (name: string, over: Partial<ReadableRepo> = {}): ReadableRepo => ({
  name,
  path: `/w/${name}`,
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

const broken = (name: string, error: string): UnreadableRepo => ({ name, path: `/w/${name}`, error });

const ctx = (over: Partial<RepoRowContext> = {}): RepoRowContext => ({
  selected: undefined,
  hidden: new Set(),
  fetching: new Set(),
  ...over,
});

test('a clean repo shows a green dot, its branch and nothing else', () => {
  assert.deepEqual(repoRowView(repo('app', { upstream: 'origin/main' }), false, ctx()), {
    current: false,
    hidden: false,
    lead: { type: 'dot', state: 'ok' },
    name: { text: 'app', title: undefined },
    arrows: undefined,
    hideTip: 'tipHideRepo',
    statusLine: {
      type: 'status',
      branch: { type: 'named', name: 'main' },
      counts: [],
      noUpstream: false,
      stash: undefined,
    },
  });
});

test('the selected repo is current, a hidden repo offers to unhide', () => {
  const view = repoRowView(repo('app'), false, ctx({ selected: '/w/app', hidden: new Set(['/w/app']) }));
  assert.equal(view.current, true);
  assert.equal(view.hidden, true);
  assert.equal(view.hideTip, 'tipUnhideRepo');
  assert.equal(repoRowView(repo('other'), false, ctx({ selected: '/w/app' })).current, false);
});

test('a repo being fetched shows the spinner instead of the dot', () => {
  const view = repoRowView(repo('app'), false, ctx({ fetching: new Set(['/w/app']) }));
  assert.deepEqual(view.lead, { type: 'spinner', title: 'fetchRunning' });
  assert.deepEqual(repoRowView(repo('app'), false, ctx({ fetching: new Set(['/w/x']) })).lead, {
    type: 'dot',
    state: 'ok',
  });
});

test('the dot follows the worst state: conflicts, then changes, then behind', () => {
  const state = (over: Partial<ReadableRepo>) => repoRowView(repo('a', over), false, ctx()).lead;
  assert.deepEqual(state({ conflicts: 1, unstaged: 3, behind: 2 }), { type: 'dot', state: 'danger' });
  assert.deepEqual(state({ untracked: 1, behind: 2 }), { type: 'dot', state: 'warn' });
  assert.deepEqual(state({ behind: 2 }), { type: 'dot', state: 'info' });
});

test('in the tree the row shows the last segment and keeps the full name as its title', () => {
  const view = repoRowView(repo('work/tools/app'), true, ctx());
  assert.deepEqual(view.name, { text: 'app', title: 'work/tools/app' });
  assert.deepEqual(repoRowView(repo('work/tools/app'), false, ctx()).name, {
    text: 'work/tools/app',
    title: undefined,
  });
});

test('ahead and behind show as arrows with the upstream, only when one of them is not zero', () => {
  assert.deepEqual(repoRowView(repo('a', { ahead: 2, behind: 1, upstream: 'origin/main' }), false, ctx()).arrows, {
    ahead: 2,
    behind: 1,
    upstream: 'origin/main',
  });
  assert.deepEqual(repoRowView(repo('a', { behind: 4 }), false, ctx()).arrows, {
    ahead: 0,
    behind: 4,
    upstream: '',
  });
  assert.equal(repoRowView(repo('a'), false, ctx()).arrows, undefined);
});

test('an unreadable repo shows the first line of its error and no arrows', () => {
  const view = repoRowView(broken('bad', 'fatal: not a repo\nhint: ...'), false, ctx());
  assert.deepEqual(view.lead, { type: 'dot', state: 'err' });
  assert.deepEqual(view.statusLine, { type: 'error', message: 'fatal: not a repo' });
  assert.equal(view.arrows, undefined);
});

test('a detached HEAD shows the word for it and is not reported as lacking an upstream', () => {
  const view = repoRowView(repo('a', { detached: true }), false, ctx());
  assert.deepEqual(view.statusLine, {
    type: 'status',
    branch: { type: 'detached' },
    counts: [],
    noUpstream: false,
    stash: undefined,
  });
});

test('a branch without an upstream says so, a stash shows its count', () => {
  const view = repoRowView(repo('a', { stash: 3 }), false, ctx());
  assert.equal(view.statusLine.type === 'status' && view.statusLine.noUpstream, true);
  assert.equal(view.statusLine.type === 'status' && view.statusLine.stash, 3);
});

test('the counts keep the order conflicts, staged, modified, untracked and skip zeros', () => {
  const view = repoRowView(repo('a', { conflicts: 1, staged: 2, unstaged: 0, untracked: 4 }), false, ctx());
  assert.deepEqual(view.statusLine.type === 'status' && view.statusLine.counts.map((c) => c.label), [
    '1 !',
    '2 S',
    '4 ?',
  ]);
});
