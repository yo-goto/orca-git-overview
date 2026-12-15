import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { isDeletedDiff, openableRepo } from '../../src/core/diff/diff';

const text = fc.string({ unit: fc.constantFrom('a', 'b', 'c', ' ', 'x', '.', ';', '{'), maxLength: 12 });

test('invariant: diff-open-deletion-has-no-new-side: a diff of only removed lines is a deletion and cannot be opened', () => {
  fc.assert(
    fc.property(fc.array(text, { minLength: 1, maxLength: 8 }), fc.boolean(), (lines, withHeader) => {
      const body = `@@ -1,${lines.length} +0,0 @@\n${lines.map((l) => `-${l}`).join('\n')}`;
      const diff = withHeader ? `deleted file mode 100644\n${body}` : body;
      assert.equal(isDeletedDiff(diff), true);
      assert.equal(openableRepo({ title: 't', file: 'x', diff, repoPath: '/r' }), undefined);
    }),
  );
});

test('invariant: diff-open-added-line-is-openable: a diff with an added line is never a deletion', () => {
  fc.assert(
    fc.property(fc.array(text, { maxLength: 5 }), text, fc.array(text, { maxLength: 5 }), (before, added, after) => {
      const lines = [...before.map((l) => `-${l}`), `+${added}`, ...after.map((l) => ` ${l}`)];
      const diff = `@@ -1,${before.length + after.length} +1,${after.length + 1} @@\n${lines.join('\n')}`;
      assert.equal(isDeletedDiff(diff), false);
      assert.equal(openableRepo({ title: 't', file: 'x', diff, repoPath: '/r' }), '/r');
    }),
  );
});
