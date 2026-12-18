import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { menuBlocks, ROW_ACTIONS } from '../../src/core/panel/rowmenu';

test('invariant: row-menu-keeps-each-offered-action: menuBlocks: each offered action appears once, in the fixed order, with no empty block', () => {
  fc.assert(
    fc.property(fc.shuffledSubarray([...ROW_ACTIONS]), (offered) => {
      const blocks = menuBlocks(offered);
      assert.ok(blocks.every((block) => block.length > 0));
      assert.deepEqual(
        blocks.flat(),
        ROW_ACTIONS.filter((a) => offered.includes(a)),
      );
    }),
  );
});
