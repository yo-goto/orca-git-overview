import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { TABS } from '../../src/core/panel/prefs';
import { loadsFor } from '../../src/core/panel/selection';

test('invariant: pr-load-visible-only: changing local load state cannot trigger a PR fetch in another tab', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...TABS),
      fc.constantFrom('select' as const, 'rescan' as const, 'tab' as const),
      fc.boolean(),
      (tab, event, hasGraph) => {
        assert.equal(loadsFor(event, tab, hasGraph).includes('pr'), tab === 'pr' && event !== 'rescan');
      },
    ),
  );
});
