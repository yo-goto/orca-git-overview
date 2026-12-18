import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { sameDigest, sizeCanMatch, textDigest } from '../../src/core/diff/match';

const text = fc.string({ unit: 'binary' }).filter((s) => !s.startsWith('\uFEFF'));

test('invariant: diff-match-equal-texts-only: textDigest: two texts match exactly when they are equal', () => {
  fc.assert(
    fc.property(text, text, (a, b) => {
      assert.equal(sameDigest(textDigest(a), textDigest(b)), a === b);
      assert.ok(sameDigest(textDigest(a), textDigest(`\uFEFF${a}`)));
    }),
  );
});

test('invariant: diff-match-size-never-excludes: sizeCanMatch: the file holding the text is always read', () => {
  fc.assert(
    fc.property(text, fc.boolean(), (s, bom) => {
      const bytes = new TextEncoder().encode(bom ? `\uFEFF${s}` : s).length;
      assert.ok(sizeCanMatch(bytes, textDigest(s).length));
    }),
  );
});
