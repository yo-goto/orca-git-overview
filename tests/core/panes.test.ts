import assert from 'node:assert/strict';
import { test } from 'vitest';

import { PANE_KEYS, paneLayout, type PaneInput } from '../../src/core/panel/panes';

const input = (over: Partial<PaneInput> = {}): PaneInput => ({
  closed: new Set(),
  hasRepo: false,
  hasCommit: false,
  reposR: 0.4,
  paneR: 0.6,
  ...over,
});

test('without a selected repo the repositories pane takes the whole height', () => {
  assert.deepEqual(paneLayout(input()), {
    repos: { type: 'fill', weight: 1 },
    repo: undefined,
    commit: undefined,
    reposSplitter: false,
    commitSplitter: false,
  });
});

test('with a selected repo the repositories pane only fits its rows, up to its share', () => {
  assert.deepEqual(paneLayout(input({ hasRepo: true })), {
    repos: { type: 'fit', maxShare: 0.4 },
    repo: { type: 'fill', weight: 1 },
    commit: undefined,
    reposSplitter: true,
    commitSplitter: false,
  });
});

test('an open commit shares the height left with the repo pane', () => {
  const layout = paneLayout(input({ hasRepo: true, hasCommit: true, paneR: 0.75 }));
  assert.deepEqual(layout.repo, { type: 'fill', weight: 0.75 });
  assert.deepEqual(layout.commit, { type: 'fill', weight: 0.25 });
  assert.equal(layout.commitSplitter, true);
});

test('there is no commit pane without a repo', () => {
  assert.equal(paneLayout(input({ hasCommit: true })).commit, undefined);
});

test('a collapsed pane leaves its height to the others and loses its splitter', () => {
  const closed = new Set([PANE_KEYS.repo]);
  const layout = paneLayout(input({ hasRepo: true, hasCommit: true, closed }));
  assert.deepEqual(layout.repo, { type: 'collapsed' });
  assert.deepEqual(layout.commit, { type: 'fill', weight: 1 });
  assert.deepEqual([layout.reposSplitter, layout.commitSplitter], [false, false]);
});

test('the repositories pane takes the whole height when the others are collapsed', () => {
  const closed = new Set([PANE_KEYS.repo]);
  assert.deepEqual(paneLayout(input({ hasRepo: true, closed })).repos, { type: 'fill', weight: 1 });
});
