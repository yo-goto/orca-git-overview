import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parsePullRequest } from '../../src/core/pr';

const base = {
  number: 42,
  title: 'Add PR tab',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/r/pull/42',
  baseRefName: 'main',
  headRefName: 'feat/pr',
  statusCheckRollup: [],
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
      checks: 'none',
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
  const checks = (rollup: unknown) => {
    const r = parse({ ...base, statusCheckRollup: rollup });
    return r.ok ? r.value.checks : undefined;
  };

  assert.equal(checks([run('COMPLETED', 'SUCCESS'), ctx('SUCCESS')]), 'passing');
  assert.equal(checks([run('COMPLETED', 'SKIPPED'), run('COMPLETED', 'NEUTRAL')]), 'passing');
  assert.equal(checks([run('COMPLETED', 'SUCCESS'), run('IN_PROGRESS', '')]), 'pending');
  assert.equal(checks([ctx('PENDING')]), 'pending');
  assert.equal(checks([run('IN_PROGRESS', ''), run('COMPLETED', 'FAILURE')]), 'failing');
  assert.equal(checks([ctx('ERROR')]), 'failing');
  assert.equal(checks([run('COMPLETED', 'TIMED_OUT')]), 'failing');
  assert.equal(checks([]), 'none');
  assert.equal(checks(null), 'none');
});
