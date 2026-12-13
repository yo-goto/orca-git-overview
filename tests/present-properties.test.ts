import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { summaryChips } from '../core/panel/present';

const count = fc.nat(3);

test('summaryChips: an "ok" chip never appears next to a "warn" or "danger" chip', () => {
  const summaries = fc.record({
    total: count,
    dirty: count,
    behind: count,
    ahead: count,
    conflicts: count,
    errors: count,
    branches: count,
  });
  fc.assert(
    fc.property(summaries, (s) => {
      const statuses = new Set(summaryChips(s).map((c) => c.status));
      assert.ok(!(statuses.has('ok') && (statuses.has('warn') || statuses.has('danger'))));
    }),
  );
});
