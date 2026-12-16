import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  parsePrFilePages,
  prFileDiff,
  unpushedCount,
  parsePullRequest,
  pullRequestStatus,
  pullRequestOutcome,
  checkSummary,
  countChecks,
  lineTotals,
} from '../../src/core/pr';

const base = {
  number: 42,
  title: 'Add PR tab',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/r/pull/42',
  baseRefName: 'main',
  headRefName: 'feat/pr',
  headRefOid: 'a'.repeat(40),
  files: [{ path: 'src/pr.ts', changeType: 'MODIFIED', additions: 3, deletions: 1 }],
  commits: [],
  changedFiles: 1,
  statusCheckRollup: [],
  body: 'Why this change',
};

const parse = (value: unknown) => parsePullRequest(JSON.stringify(value));

test('pr: parses the gh pr view output into a pull request', () => {
  assert.deepEqual(parse(base), {
    ok: true,
    value: {
      number: 42,
      title: 'Add PR tab',
      state: 'open',
      isDraft: false,
      url: 'https://github.com/o/r/pull/42',
      baseRefName: 'main',
      headRefName: 'feat/pr',
      headRefOid: 'a'.repeat(40),
      files: [{ path: 'src/pr.ts', statusLetter: 'M', additions: 3, deletions: 1 }],
      commits: [],
      totalFiles: 1,
      body: 'Why this change',
      checks: [],
    },
  });
});

test('pr: maps the state of closed and merged pull requests', () => {
  for (const [raw, state] of [
    ['CLOSED', 'closed'],
    ['MERGED', 'merged'],
  ] as const) {
    const r = parse({ ...base, state: raw });
    assert.ok(r.ok && r.value.state === state);
  }
});

test('pr: returns an invalid-json error for malformed output', () => {
  assert.deepEqual(parsePullRequest('not json'), { ok: false, error: { type: 'invalid-json' } });
  assert.deepEqual(parsePullRequest(''), { ok: false, error: { type: 'invalid-json' } });
});

test('pr: returns a malformed error naming the first bad field', () => {
  assert.deepEqual(parse([]), { ok: false, error: { type: 'malformed', field: 'root' } });
  assert.deepEqual(parse(null), { ok: false, error: { type: 'malformed', field: 'root' } });
  assert.deepEqual(parse({ ...base, number: '42' }), { ok: false, error: { type: 'malformed', field: 'number' } });
  assert.deepEqual(parse({ ...base, state: 'DRAFTED' }), { ok: false, error: { type: 'malformed', field: 'state' } });
  for (const state of ['toString', '__proto__', 'open', '']) {
    assert.deepEqual(parse({ ...base, state }), { ok: false, error: { type: 'malformed', field: 'state' } });
  }
  const { title: _title, ...noTitle } = base;
  assert.deepEqual(parse(noTitle), { ok: false, error: { type: 'malformed', field: 'title' } });
});

test('pr: summarizes check runs and status contexts', () => {
  const run = (status: string, conclusion: string) => ({ __typename: 'CheckRun', status, conclusion });
  const ctx = (state: string) => ({ __typename: 'StatusContext', state });
  const summary = (rollup: unknown) => {
    const r = parse({ ...base, statusCheckRollup: rollup });
    return r.ok ? checkSummary(r.value.checks) : undefined;
  };

  assert.equal(summary([run('COMPLETED', 'SUCCESS'), ctx('SUCCESS')]), 'passing');
  assert.equal(summary([run('COMPLETED', 'SKIPPED'), run('COMPLETED', 'NEUTRAL')]), 'passing');
  assert.equal(summary([run('COMPLETED', 'SUCCESS'), run('IN_PROGRESS', '')]), 'pending');
  assert.equal(summary([ctx('PENDING')]), 'pending');
  assert.equal(summary([run('IN_PROGRESS', ''), run('COMPLETED', 'FAILURE')]), 'failing');
  assert.equal(summary([ctx('ERROR')]), 'failing');
  assert.equal(summary([run('COMPLETED', 'TIMED_OUT')]), 'failing');
  assert.equal(summary([]), 'none');
  assert.equal(summary(null), 'none');
});

test('pr: parses the description and each check with its name, log and duration', () => {
  const r = parse({
    ...base,
    statusCheckRollup: [
      {
        __typename: 'CheckRun',
        name: 'test',
        status: 'COMPLETED',
        conclusion: 'FAILURE',
        detailsUrl: 'https://github.com/o/r/actions/runs/1',
        startedAt: '2026-12-16T10:00:00Z',
        completedAt: '2026-12-16T10:02:10Z',
      },
      { __typename: 'StatusContext', context: 'ci/legacy', state: 'PENDING', targetUrl: 'javascript:alert(1)' },
      { __typename: 'CheckRun', name: 'build', status: 'IN_PROGRESS', completedAt: '0001-01-01T00:00:00Z' },
    ],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.value.checks, [
    { name: 'test', state: 'failing', url: 'https://github.com/o/r/actions/runs/1', seconds: 130 },
    { name: 'ci/legacy', state: 'pending' },
    { name: 'build', state: 'pending' },
  ]);
});

test('pr: a pull request without a description has an empty one, and a non-text body is malformed', () => {
  const none = parse({ ...base, body: null });
  assert.ok(none.ok && none.value.body === '');
  assert.deepEqual(parse({ ...base, body: 4 }), { ok: false, error: { type: 'malformed', field: 'body' } });
});

const prJson = JSON.stringify(base);

test('pr: an outcome carries the pull request when gh ran', () => {
  const outcome = pullRequestOutcome({ type: 'ran', stdout: prJson });
  assert.ok(outcome.ok && outcome.pr.number === 42);
});

test('pr: reports a missing gh binary', () => {
  assert.deepEqual(pullRequestOutcome({ type: 'missing' }), { ok: false, reason: 'gh-missing', error: '' });
});

test('pr: reports a branch without a pull request', () => {
  const stderr = 'no pull requests found for branch "feat/x"\n';
  assert.deepEqual(pullRequestOutcome({ type: 'failed', code: 1, stderr }), {
    ok: false,
    reason: 'no-pull-request',
    error: 'no pull requests found for branch "feat/x"',
  });
});

test('pr: reports a missing login by the exit code of gh', () => {
  const stderr = 'To get started with GitHub CLI, please run:  gh auth login\n';
  const outcome = pullRequestOutcome({ type: 'failed', code: 4, stderr });
  assert.ok(!outcome.ok && outcome.reason === 'unauthenticated');
});

test('pr: reports any other gh failure with its message', () => {
  assert.deepEqual(pullRequestOutcome({ type: 'failed', code: 1, stderr: 'no git remotes found\n' }), {
    ok: false,
    reason: 'failed',
    error: 'no git remotes found',
  });
  const timedOut = pullRequestOutcome({ type: 'failed', code: undefined, stderr: '' });
  assert.ok(!timedOut.ok && timedOut.reason === 'failed');
});

test('pr: reports output that is not a pull request as unreadable', () => {
  const outcome = pullRequestOutcome({ type: 'ran', stdout: 'not json' });
  assert.deepEqual(outcome, { ok: false, reason: 'unreadable', error: 'invalid-json' });
  const field = pullRequestOutcome({ type: 'ran', stdout: JSON.stringify({ ...base, number: 'x' }) });
  assert.deepEqual(field, { ok: false, reason: 'unreadable', error: 'malformed: number' });
});

test('pr: draft status applies only to open pull requests', () => {
  assert.equal(pullRequestStatus({ state: 'open', isDraft: true }), 'draft');
  assert.equal(pullRequestStatus({ state: 'open', isDraft: false }), 'open');
  assert.equal(pullRequestStatus({ state: 'merged', isDraft: true }), 'merged');
  assert.equal(pullRequestStatus({ state: 'closed', isDraft: true }), 'closed');
});

test('pr: rejects missing file lists and invalid PR head hashes', () => {
  for (const over of [{ files: undefined }, { files: [{ path: 4 }] }, { headRefOid: 'not-a-hash' }]) {
    assert.equal(parse({ ...base, ...over }).ok, false);
  }
});

const patch = (file: string, content: string) =>
  `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-old\n+${content}\n`;

test('pr: selects only the requested file from a multi-file PR diff', () => {
  const first = patch('a.txt', 'first');
  const second = patch('dir/b.txt', 'second');
  assert.equal(prFileDiff(first + second, 'dir/b.txt'), second);
  assert.equal(prFileDiff(first + second, 'missing'), undefined);
});

test('pr: finds deleted, renamed, binary and quoted paths in a PR diff', () => {
  const deleted = 'diff --git a/gone b/gone\ndeleted file mode 100644\n--- a/gone\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n';
  const renamed = 'diff --git a/old b/new\nsimilarity index 100%\nrename from old\nrename to new\n';
  const binary = 'diff --git a/image.png b/image.png\nBinary files a/image.png and b/image.png differ\n';
  const quoted = 'diff --git "a/a\\tb" "b/a\\tb"\n--- "a/a\\tb"\n+++ "b/a\\tb"\n@@ -1 +1 @@\n-x\n+y\n';
  for (const [diff, file] of [
    [deleted, 'gone'],
    [renamed, 'new'],
    [binary, 'image.png'],
    [quoted, 'a\tb'],
  ]) {
    assert.equal(prFileDiff(diff!, file!), diff);
  }
});

test('pr: flags unpushed commits against the PR head', () => {
  assert.equal(unpushedCount('3\n'), 3);
  assert.equal(unpushedCount('0\n'), 0);
  for (const value of ['', '-1', 'NaN', '1.5', undefined]) assert.equal(unpushedCount(value), undefined);
});

test('pr: ignores the header separator tab after a path with spaces', () => {
  const diff = 'diff --git a/a b b/a b\n--- a/a b\t\n+++ b/a b\t\n@@ -1 +1 @@\n-x\n+y\n';
  assert.equal(prFileDiff(diff, 'a b'), diff);
});

test('pr: parses every page of the API file list and rejects malformed pages', () => {
  const file = (filename: string, status: string) => ({ filename, status, additions: 2, deletions: 0 });
  assert.deepEqual(parsePrFilePages(JSON.stringify([[file('a', 'added')], [file('b', 'removed')]])), {
    ok: true,
    value: [
      { path: 'a', statusLetter: 'A', additions: 2, deletions: 0 },
      { path: 'b', statusLetter: 'D', additions: 2, deletions: 0 },
    ],
  });
  for (const text of ['invalid', '{}', '[null]', '[[{"filename":4}]]']) assert.equal(parsePrFilePages(text).ok, false);
});

test('pr: counts the checks by state', () => {
  const check = (state: 'passing' | 'pending' | 'failing') => ({ name: state, state });
  assert.deepEqual(countChecks([check('passing'), check('failing'), check('passing')]), {
    passing: 2,
    pending: 0,
    failing: 1,
  });
});

test('pr: maps each change type to the status letter of the file', () => {
  const types = ['ADDED', 'MODIFIED', 'DELETED', 'RENAMED', 'COPIED', 'CHANGED'];
  const files = types.map((changeType) => ({ path: changeType, changeType, additions: 0, deletions: 0 }));
  const r = parse({ ...base, files });
  assert.ok(r.ok);
  assert.deepEqual(
    r.value.files.map((f) => f.statusLetter),
    ['A', 'M', 'D', 'R', 'C', 'M'],
  );
});

test('pr: parses the commits with their author and time', () => {
  const r = parse({
    ...base,
    commits: [
      {
        oid: 'b'.repeat(40),
        messageHeadline: 'feat: one',
        committedDate: '2026-12-16T10:00:00Z',
        authors: [{ login: 'yo', name: 'Yo' }],
      },
      {
        oid: 'c'.repeat(40),
        messageHeadline: 'two',
        committedDate: 'never',
        authors: [{ login: '', name: 'No Login' }],
      },
    ],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.value.commits, [
    { oid: 'b'.repeat(40), headline: 'feat: one', author: 'yo', time: Date.parse('2026-12-16T10:00:00Z') },
    { oid: 'c'.repeat(40), headline: 'two', author: 'No Login' },
  ]);
  assert.deepEqual(parse({ ...base, commits: [{ oid: 4 }] }), {
    ok: false,
    error: { type: 'malformed', field: 'commits' },
  });
});

test('pr: adds up the changed lines of the files', () => {
  const file = (additions: number, deletions: number) => ({ path: 'a', statusLetter: 'M', additions, deletions });
  assert.deepEqual(lineTotals([file(3, 1), file(4, 2)]), { additions: 7, deletions: 3 });
});
