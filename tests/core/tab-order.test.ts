import assert from 'node:assert/strict';
import { test } from 'vitest';

import { tabDropSide, moveTab, parsePrefs, parseTabOrder, TABS } from '../../src/core/panel/prefs';

test('tab order: defaults preserve the existing order and saved order survives parsing', () => {
  assert.deepEqual(parsePrefs({}).tabOrder, ['explorer', 'bookmarks', 'changes', 'branches', 'graph', 'pr']);
  const order = ['graph', 'explorer', 'branches', 'bookmarks', 'changes'];
  assert.deepEqual(parsePrefs({ tabOrder: order }).tabOrder, [...order, 'pr']);
});

test('tab order: ignores unknown values and duplicates, and appends missing tabs', () => {
  assert.deepEqual(parseTabOrder(['graph', 'unknown', null, 'graph', 'changes']), [
    'graph',
    'changes',
    'explorer',
    'bookmarks',
    'branches',
    'pr',
  ]);
  assert.deepEqual(parseTabOrder('graph'), TABS);
});

test('tab order: moves in either direction without changing the other tabs', () => {
  assert.deepEqual(moveTab(TABS, 'explorer', 'graph'), ['bookmarks', 'changes', 'branches', 'graph', 'explorer', 'pr']);
  assert.deepEqual(moveTab(TABS, 'graph', 'bookmarks'), [
    'explorer',
    'graph',
    'bookmarks',
    'changes',
    'branches',
    'pr',
  ]);
  assert.equal(moveTab(TABS, 'changes', 'changes'), TABS);
  assert.equal(moveTab([], 'changes', 'graph').length, 0);
});

test('tab drop marker: points to the insertion edge, with no marker for a no-op or missing tab', () => {
  assert.equal(tabDropSide(TABS, 'explorer', 'graph'), 'after');
  assert.equal(tabDropSide(TABS, 'graph', 'explorer'), 'before');
  assert.equal(tabDropSide(TABS, 'graph', 'graph'), undefined);
  assert.equal(tabDropSide([], 'graph', 'explorer'), undefined);
  assert.equal(tabDropSide(['graph'], 'graph', 'explorer'), undefined);
  assert.equal(tabDropSide(['explorer'], 'graph', 'explorer'), undefined);
});
