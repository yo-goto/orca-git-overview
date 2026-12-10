import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyGraph, beginCommit, beginGraphLoad, closeCommit, emptyGraph, endCommit } from '../shared/graphstate';
import type { GraphCommit } from '../protocol/protocol';

const commit = (hash: string): GraphCommit => ({ hash, parents: [], refs: [], author: 'a', at: 0, subject: hash });
const page = (...hashes: string[]) => ({ commits: hashes.map(commit), head: hashes[0] ?? null, hasMore: false });
const detail = { body: 'b', files: [{ path: 'f', code: 'M' }] };

const selected = () => {
  const g = emptyGraph(300, '');
  applyGraph(g, page('b', 'a'));
  beginCommit(g, 'a');
  endCommit(g, 'a', { detail });
  g.commit!.fileSel = detail.files[0]!;
  return g;
};

test('beginGraphLoad: records the request and clears the previous graph error', () => {
  const g = selected();
  g.note = 'Graph: boom';
  g.loading = false;
  beginGraphLoad(g, 600, 'main');
  assert.deepEqual([g.loading, g.limit, g.branch, g.note], [true, 600, 'main', '']);
  assert.equal(g.commit?.hash, 'a');
});

test('applyGraph: keeps the open commit while it is still listed', () => {
  const g = selected();
  applyGraph(g, page('c', 'b', 'a'));
  assert.deepEqual(g.commit?.detail, { type: 'ready', value: detail });
  assert.deepEqual([g.commits.length, g.head], [3, 'c']);
});

test('applyGraph: closes the commit when it is gone', () => {
  const g = selected();
  applyGraph(g, page('b'));
  assert.equal(g.commit, null);
});

test('beginCommit: drops the previous detail and file while the next one loads', () => {
  const g = selected();
  beginCommit(g, 'b');
  assert.deepEqual(g.commit, { hash: 'b', detail: { type: 'loading' }, fileSel: null });
});

test('endCommit: shows the error, and ignores answers for another commit', () => {
  const g = selected();
  beginCommit(g, 'b');
  endCommit(g, 'a', { detail });
  assert.deepEqual(g.commit?.detail, { type: 'loading' });
  endCommit(g, 'b', { error: 'boom' });
  assert.deepEqual(g.commit?.detail, { type: 'failed', message: 'boom' });
});

test('endCommit: an answer after closing does not reopen the commit', () => {
  const g = selected();
  beginCommit(g, 'b');
  closeCommit(g);
  endCommit(g, 'b', { detail });
  assert.equal(g.commit, null);
});

test('closeCommit: the graph error stays when the commit closes', () => {
  const g = selected();
  g.note = 'Graph: boom';
  closeCommit(g);
  assert.equal(g.note, 'Graph: boom');
});
