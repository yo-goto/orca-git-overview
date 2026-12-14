import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { GraphCommit } from '../../src/protocol/protocol';

import {
  applyGraph,
  beginCommit,
  beginGraphLoad,
  closeCommit,
  emptyGraph,
  endCommit,
  selectCommitFile,
  type GraphPage,
} from '../../src/core/graph/state';

const commit = (hash: string): GraphCommit => ({ hash, parents: [], refs: [], author: 'a', at: 0, subject: hash });
const page = (...hashes: string[]): GraphPage => ({
  commits: hashes.map(commit),
  ...(hashes[0] === undefined ? {} : { head: hashes[0] }),
  hasMore: false,
});
const detail = { body: 'b', files: [{ path: 'f', statusLetter: 'M' }] };

const selected = () => {
  const g = endCommit(beginCommit(applyGraph(emptyGraph(300, ''), page('b', 'a')), 'a'), 'a', { detail });
  return { ...g, commit: { ...g.commit!, fileSel: detail.files[0]! } };
};

test('beginGraphLoad: records the request and clears the previous graph error', () => {
  const g = beginGraphLoad({ ...selected(), notice: 'Graph: boom', loading: false }, 600, 'main');
  assert.deepEqual([g.loading, g.limit, g.branch, g.notice], [true, 600, 'main', '']);
  assert.equal(g.commit?.hash, 'a');
});

test('applyGraph: keeps the open commit while it is still listed', () => {
  const g = applyGraph(selected(), page('c', 'b', 'a'));
  assert.deepEqual(g.commit?.detail, { type: 'ready', value: detail });
  assert.deepEqual([g.commits.length, g.head], [3, 'c']);
});

test('applyGraph: closes the commit when it is gone', () => {
  const g = applyGraph(selected(), page('b'));
  assert.equal(g.commit, undefined);
});

test('beginCommit: drops the previous detail and file while the next one loads', () => {
  const g = beginCommit(selected(), 'b');
  assert.deepEqual(g.commit, { hash: 'b', detail: { type: 'loading' }, fileSel: undefined });
});

test('endCommit: shows the error, and ignores answers for another commit', () => {
  const g = endCommit(beginCommit(selected(), 'b'), 'a', { detail });
  assert.deepEqual(g.commit?.detail, { type: 'loading' });
  assert.deepEqual(endCommit(g, 'b', { error: 'boom' }).commit?.detail, { type: 'failed', message: 'boom' });
});

test('endCommit: an answer after closing does not reopen the commit', () => {
  const g = endCommit(closeCommit(beginCommit(selected(), 'b')), 'b', { detail });
  assert.equal(g.commit, undefined);
});

test('closeCommit: the graph error stays when the commit closes', () => {
  const g = closeCommit({ ...selected(), notice: 'Graph: boom' });
  assert.equal(g.notice, 'Graph: boom');
});

test('selectCommitFile: selects the file of the open commit only', () => {
  const file = { path: 'g', statusLetter: 'A' };
  assert.equal(selectCommitFile(selected(), 'a', file).commit?.fileSel, file);
  assert.deepEqual(selectCommitFile(selected(), 'b', file), selected());
});

test('the transitions leave the given graph unchanged', () => {
  const g = selected();
  const before = structuredClone(g);
  beginGraphLoad(g, 600, 'main');
  applyGraph(g, page('c'));
  beginCommit(g, 'c');
  endCommit(g, 'a', { error: 'boom' });
  closeCommit(g);
  selectCommitFile(g, 'a', { path: 'g', statusLetter: 'A' });
  assert.deepEqual(g, before);
});
