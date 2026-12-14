import assert from 'node:assert/strict';
import { test } from 'vitest';

import { moveTab, parsePrefs, parseTabOrder, TABS } from '../core/panel/prefs';

test('tab order: defaults preserve the existing order and saved order survives parsing', () => {
  assert.deepEqual(parsePrefs({}).tabOrder, ['explorer', 'bookmarks', 'changes', 'branches', 'graph']);
  const order = ['graph', 'explorer', 'branches', 'bookmarks', 'changes'];
  assert.deepEqual(parsePrefs({ tabOrder: order }).tabOrder, order);
});

test('tab order: ignores unknown values and duplicates, and appends missing tabs', () => {
  assert.deepEqual(parseTabOrder(['graph', 'unknown', null, 'graph', 'changes']), [
    'graph',
    'changes',
    'explorer',
    'bookmarks',
    'branches',
  ]);
  assert.deepEqual(parseTabOrder('graph'), TABS);
});

test('tab order: moves in either direction without changing the other tabs', () => {
  assert.deepEqual(moveTab(TABS, 'explorer', 'graph'), ['bookmarks', 'changes', 'branches', 'graph', 'explorer']);
  assert.deepEqual(moveTab(TABS, 'graph', 'bookmarks'), ['explorer', 'graph', 'bookmarks', 'changes', 'branches']);
  assert.equal(moveTab(TABS, 'changes', 'changes'), TABS);
  assert.equal(moveTab([], 'changes', 'graph').length, 0);
});
