import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { summaryChips } from '../../src/core/panel/present';

const count = fc.nat();

test('invariant: present-routine-state-keeps-exception-chips: summaryChips: routine state and total do not affect exception chips', () => {
  fc.assert(
    fc.property(
      fc.record({ total: count, dirty: count, behind: count, ahead: count, branches: count }),
      count,
      count,
      (routine, errors, conflicts) => {
        const exceptions = { errors, conflicts };
        const baseline = { total: 0, dirty: 0, behind: 0, ahead: 0, branches: 0 };
        assert.deepEqual(summaryChips({ ...routine, ...exceptions }), summaryChips({ ...baseline, ...exceptions }));
      },
    ),
  );
});
