import assert from 'node:assert/strict';
import { test } from 'vitest';

import { CURRENT_BRANCH, graphRows, splitMessage } from '../../src/core/graph/layout';

const commits = [
  { hash: 'b', parents: ['a'] },
  { hash: 'a', parents: [] },
];

test('graphRows: uncommitted changes sit on top of HEAD', () => {
  const g = graphRows(commits, 'b', { branch: '', dirty: true });
  assert.equal(g.uncommitted, true);
  assert.equal(g.rows.length, 3);
  assert.deepEqual(g.rows[0]!.parents, ['b']);
  assert.equal(g.rows[0]!.uncommitted, true);
});

test('graphRows: the current branch keeps the uncommitted row on top of HEAD', () => {
  const g = graphRows(commits, 'b', { branch: CURRENT_BRANCH, dirty: true });
  assert.equal(g.uncommitted, true);
  assert.deepEqual(g.rows[0]!.parents, ['b']);
});

test('graphRows: no uncommitted row when clean, filtered to a branch, or without HEAD', () => {
  for (const [head, opts] of [
    ['b', { branch: '', dirty: false }],
    ['b', { branch: 'main', dirty: true }],
    [undefined, { branch: '', dirty: true }],
  ] as const) {
    const g = graphRows(commits, head, opts);
    assert.equal(g.uncommitted, false);
    assert.deepEqual(g.rows, commits);
  }
});

test('graphRows: the layout key changes with the history, not only with its length', () => {
  const opts = { branch: '', dirty: false };
  const key = graphRows(commits, 'b', opts).key;
  assert.equal(graphRows(commits, 'b', opts).key, key);
  assert.notEqual(graphRows([commits[0]!, { hash: 'rebased', parents: [] }], 'b', opts).key, key);
  assert.notEqual(graphRows(commits, 'a', opts).key, key);
  assert.notEqual(graphRows(commits, 'b', { branch: '', dirty: true }).key, key);
});

test('splitMessage: first line, then the trimmed body', () => {
  assert.deepEqual(splitMessage('title\n\nbody\nmore\n'), { subject: 'title', rest: 'body\nmore' });
  assert.deepEqual(splitMessage('title\n  \n'), { subject: 'title', rest: '' });
});
