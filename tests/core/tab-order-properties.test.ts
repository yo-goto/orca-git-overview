import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { initialState, update } from '../../src/core/panel/model';
import { tabDropSide, moveTab, parseTabOrder, TABS } from '../../src/core/panel/prefs';

const tab = fc.constantFrom(...TABS);
const orders = fc.shuffledSubarray([...TABS], { minLength: TABS.length });

test('invariant: tab-order-each-tab-once-idempotent: tab order: any stored value yields each tab exactly once and normalization is idempotent', () => {
  fc.assert(
    fc.property(fc.oneof(fc.jsonValue(), fc.array(fc.oneof(tab, fc.jsonValue()))), (raw) => {
      const order = parseTabOrder(raw);
      assert.deepEqual([...order].sort(), [...TABS].sort());
      assert.deepEqual(parseTabOrder(order), order);
      const saved = Array.isArray(raw) ? [...new Set(raw.filter((v) => TABS.some((t) => t === v)))] : [];
      assert.deepEqual(order.slice(0, saved.length), saved);
    }),
  );
});

test('invariant: tab-order-move-preserves-others: tab order: moving preserves membership, other tabs, the input and unrelated panel state', () => {
  fc.assert(
    fc.property(orders, tab, tab, (order, source, target) => {
      const before = [...order];
      const moved = moveTab(order, source, target);
      assert.deepEqual([...moved].sort(), [...TABS].sort());
      assert.equal(moved.indexOf(source), order.indexOf(target));
      assert.deepEqual(
        moved.filter((id) => id !== source),
        order.filter((id) => id !== source),
      );
      assert.deepEqual(order, before);
      const next = update(initialState, { type: 'pref', values: { tabOrder: moved } });
      assert.deepEqual(next, { ...initialState, tabOrder: moved });
    }),
  );
});

test('invariant: tab-drop-marker-matches-move: tab drop marker: its edge always matches the moved tab next to the target', () => {
  fc.assert(
    fc.property(orders, tab, tab, (order, source, target) => {
      const side = tabDropSide(order, source, target);
      if (source === target) {
        assert.equal(side, undefined);
        return;
      }
      const moved = moveTab(order, source, target);
      assert.equal(side, moved.indexOf(source) < moved.indexOf(target) ? 'before' : 'after');
      assert.equal(Math.abs(moved.indexOf(source) - moved.indexOf(target)), 1);
    }),
  );
});
