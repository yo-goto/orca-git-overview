import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parseWorkspaces, storedWorkspaces, WORKSPACE_LIMIT } from '../../src/core/panel/workspace-state';

const entry = fc.record(
  {
    id: fc.oneof(fc.constantFrom('a', 'b', ''), fc.anything()),
    selected: fc.anything(),
    tab: fc.oneof(fc.constantFrom('graph', 'explorer'), fc.anything()),
    scroll: fc.anything(),
    reposScroll: fc.anything(),
    closed: fc.oneof(fc.array(fc.string()), fc.anything()),
  },
  { requiredKeys: [] },
);

test('invariant: workspace-state-parse-total: parsing any stored value returns a state', () => {
  fc.assert(
    fc.property(fc.oneof(fc.anything(), fc.array(entry, { maxLength: WORKSPACE_LIMIT * 2 })), (raw) => {
      const parsed = parseWorkspaces(raw);
      assert.ok(parsed.size <= WORKSPACE_LIMIT);
      // What is written back reads as the same states
      assert.deepEqual([...parseWorkspaces(storedWorkspaces(parsed))], [...parsed]);
    }),
  );
});
