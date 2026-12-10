import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyGraph, beginCommit, beginGraphLoad, closeCommit, emptyGraph, endCommit } from '../shared/graphstate';
import type { GraphCommit } from '../src/protocol';

const commit = (hash: string): GraphCommit => ({ hash, parents: [], refs: [], author: 'a', at: 0, subject: hash });
const page = (...hashes: string[]) => ({ commits: hashes.map(commit), head: hashes[0] ?? null, hasMore: false });
const detail = { body: 'b', files: [{ path: 'f', code: 'M' }] };

const selected = () => {
  const g = emptyGraph(300, '');
  applyGraph(g, page('b', 'a'));
  beginCommit(g, 'a', 'loading');
  endCommit(g, 'a', { detail });
  g.fileSel = detail.files[0];
  return g;
};

test('beginGraphLoad: records the request and keeps the note of an open commit', () => {
  const g = emptyGraph(300, '');
  g.note = 'old';
  g.loading = false;
  beginGraphLoad(g, 600, 'main');
  assert.deepEqual([g.loading, g.limit, g.branch, g.note], [true, 600, 'main', '']);
  g.sel = 'a';
  g.note = 'kept';
  beginGraphLoad(g, 600, 'main');
  assert.equal(g.note, 'kept');
});

test('applyGraph: keeps the selection while the commit is still listed', () => {
  const g = selected();
  applyGraph(g, page('c', 'b', 'a'));
  assert.deepEqual([g.sel, g.detail, g.commits.length, g.head], ['a', detail, 3, 'c']);
});

test('applyGraph: clears the selection when the commit is gone', () => {
  const g = selected();
  applyGraph(g, page('b'));
  assert.deepEqual([g.sel, g.detail, g.fileSel], [null, null, null]);
});

test('beginCommit: drops the previous detail while the next one loads', () => {
  const g = selected();
  beginCommit(g, 'b', 'loading');
  assert.deepEqual([g.sel, g.detail, g.fileSel, g.note], ['b', null, null, 'loading']);
});

test('endCommit: shows the error, and ignores answers for another commit', () => {
  const g = selected();
  beginCommit(g, 'b', 'loading');
  endCommit(g, 'a', { detail });
  assert.deepEqual([g.detail, g.note], [null, 'loading']);
  endCommit(g, 'b', { error: 'boom' });
  assert.deepEqual([g.detail, g.note], [null, 'boom']);
  closeCommit(g);
  endCommit(g, 'b', { detail });
  assert.equal(g.detail, null);
});
