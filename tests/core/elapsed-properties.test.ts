import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { elapsedMs, elapsedSince, unitMs } from '../../src/core/panel/elapsed';

const NOW = Date.UTC(2026, 11, 15, 12, 0);
// from the future to about 10 years ago, in milliseconds
const age = fc.integer({ min: -1_000_000_000, max: 320_000_000_000 });

test('invariant: elapsed-floors-to-its-unit: elapsedSince: the result never exceeds the real age and falls short by less than one of its unit', () => {
  fc.assert(
    fc.property(age, (ms) => {
      const e = elapsedSince(NOW, NOW - ms);
      const shown = elapsedMs(e);
      assert.ok(shown <= Math.max(0, ms));
      if (e.unit === 'now') assert.ok(ms < unitMs('minute'));
      else assert.ok(ms - shown < unitMs(e.unit));
    }),
  );
});

test('invariant: elapsed-never-younger-with-age: elapsedSince: an older time never shows as less elapsed', () => {
  fc.assert(
    fc.property(age, age, (a, b) => {
      const [younger, older] = a <= b ? [a, b] : [b, a];
      assert.ok(elapsedMs(elapsedSince(NOW, NOW - older)) >= elapsedMs(elapsedSince(NOW, NOW - younger)));
    }),
  );
});
