import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ReadableRepo, UnreadableRepo } from '../../src/protocol/protocol';

import { t } from '../../src/core/i18n/i18n';
import { branchGroups, fetchReport, statusBarState, summarize } from '../../src/core/repo/summary';

const broken = (error: string, name = 'r'): UnreadableRepo => ({ name, path: `/${name}`, error });

const repo = (over: Partial<ReadableRepo> = {}): ReadableRepo => ({
  name: 'r',
  path: '/r',
  branch: 'main',
  detached: false,
  upstream: 'origin/main',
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

test('summarize: counts dirty, behind, ahead, conflicted and failed repos', () => {
  const s = summarize([
    repo(),
    repo({ unstaged: 2, ahead: 1 }),
    repo({ behind: 3, untracked: 1 }),
    repo({ conflicts: 1, staged: 1 }),
    broken('not a git repository'),
  ]);
  assert.deepEqual(s, {
    total: 5,
    dirty: 3,
    behind: 1,
    ahead: 1,
    conflicts: 1,
    errors: 1,
    branches: 1,
  });
});

test('statusBarState: clean, to look at, in error, empty', () => {
  assert.deepEqual(statusBarState(summarize([repo(), repo()]), t), {
    text: '2 repos clean',
    tone: 'success',
  });
  assert.deepEqual(statusBarState(summarize([repo({ unstaged: 1 }), repo({ behind: 1 })]), t), {
    text: '1 with changes · 1 behind',
    tone: 'warning',
  });
  assert.equal(statusBarState(summarize([broken('x')]), t).tone, 'danger');
  assert.deepEqual(statusBarState(summarize([]), t), {
    text: 'no repos',
    tone: 'neutral',
  });
  assert.equal(statusBarState(summarize([repo()]), t).text, '1 repo clean');
});

test('statusBarState: text within the 64 characters Orca allows', () => {
  const s = {
    total: 999,
    dirty: 999,
    behind: 999,
    ahead: 0,
    conflicts: 999,
    errors: 999,
    branches: 1,
  };
  assert.ok(statusBarState(s, t).text.length <= 64);
});

test('branchGroups: groups by branch, detached HEAD apart, failed repos excluded', () => {
  const groups = branchGroups([
    repo({ name: 'a' }),
    repo({ name: 'b', branch: 'develop' }),
    repo({ name: 'c' }),
    repo({ name: 'd', branch: 'main', detached: true }),
    broken('boom', 'e'),
  ]);
  assert.deepEqual(groups, [
    { branch: 'main', detached: false, repos: ['a', 'c'] },
    { branch: 'develop', detached: false, repos: ['b'] },
    { branch: 'main', detached: true, repos: ['d'] },
  ]);
  assert.equal(summarize([repo(), repo({ name: 'b', branch: 'dev' })]).branches, 2);
  assert.equal(summarize([repo(), repo({ name: 'b' })]).branches, 1);
});

test('fetchReport: one line per repo, with outcome and error', () => {
  assert.equal(
    fetchReport(
      [
        { name: 'a', outcome: { ok: true } },
        { name: 'b', outcome: { ok: true } },
      ],
      12,
      t,
    ),
    'Fetch ok on 2 repos in 12 ms\n✓ a\n✓ b',
  );
  assert.equal(
    fetchReport(
      [
        { name: 'a', outcome: { ok: true } },
        { name: 'b', outcome: { ok: false, error: 'no remote' } },
      ],
      5,
      t,
    ),
    'Fetch failed on 1 of 2\n✓ a\n✗ b: no remote',
  );
});
