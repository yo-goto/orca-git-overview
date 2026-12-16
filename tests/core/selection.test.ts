import assert from 'node:assert/strict';
import { test } from 'vitest';

import { afterScan, loadsFor } from '../../src/core/panel/selection';

test('loadsFor: picking a repo reads its files and what the open tab shows', () => {
  assert.deepEqual(loadsFor('select', 'changes', false), ['files']);
  assert.deepEqual(loadsFor('select', 'graph', false), ['files', 'graph']);
  assert.deepEqual(loadsFor('select', 'explorer', false), ['files', 'tree']);
  assert.deepEqual(loadsFor('select', 'bookmarks', false), ['files', 'tree']);
});

test('loadsFor: a rescan reloads the graph only if one is already loaded', () => {
  assert.deepEqual(loadsFor('rescan', 'graph', true), ['files', 'graph']);
  assert.deepEqual(loadsFor('rescan', 'graph', false), ['files']);
  assert.deepEqual(loadsFor('rescan', 'changes', true), ['files']);
  assert.deepEqual(loadsFor('rescan', 'explorer', true), ['files', 'tree']);
});

test('loadsFor: the pull request is read each time its tab is shown, never in the background', () => {
  assert.deepEqual(loadsFor('select', 'pr', false), ['files', 'pr']);
  assert.deepEqual(loadsFor('rescan', 'pr', false), ['files']);
  assert.deepEqual(loadsFor('tab', 'pr', false), ['pr']);
  for (const tab of ['changes', 'graph', 'explorer', 'bookmarks', 'branches'] as const)
    for (const event of ['select', 'rescan', 'tab'] as const) assert.ok(!loadsFor(event, tab, true).includes('pr'));
});

test('loadsFor: switching tabs reads the graph once and the tree every time', () => {
  assert.deepEqual(loadsFor('tab', 'graph', false), ['graph']);
  assert.deepEqual(loadsFor('tab', 'graph', true), []);
  assert.deepEqual(loadsFor('tab', 'bookmarks', true), ['tree']);
  assert.deepEqual(loadsFor('tab', 'branches', false), []);
});

const repos = [{ path: '/w/a' }];

test('afterScan: the notice is dropped only when another folder is shown', () => {
  const prev = { root: '/w', selected: undefined, notice: 'n' };
  assert.equal(afterScan(prev, { root: '/w', repos }).notice, 'n');
  assert.equal(afterScan(prev, { root: '/other', repos }).notice, '');
  assert.equal(afterScan({ ...prev, root: '' }, { root: '/w', repos }).notice, 'n');
});

test('afterScan: the selection is gone when the repo is no longer listed', () => {
  const at = (selected: string | undefined) => afterScan({ root: '/w', selected, notice: '' }, { root: '/w', repos });
  assert.equal(at('/w/a').selectionGone, false);
  assert.equal(at('/w/b').selectionGone, true);
  assert.equal(at(undefined).selectionGone, false);
});
