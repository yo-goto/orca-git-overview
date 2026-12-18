import assert from 'node:assert/strict';
import { test } from 'vitest';

import { sameDigest, sizeCanMatch, textDigest } from '../../src/core/diff/match';

test('diff match: texts that differ by one character do not match', () => {
  assert.equal(sameDigest(textDigest('const a = 1;\n'), textDigest('const a = 2;\n')), false);
  assert.equal(sameDigest(textDigest('a\n'), textDigest('a\r\n')), false);
});

test('diff match: the byte order mark does not count', () => {
  assert.deepEqual(textDigest('\uFEFFa\n'), textDigest('a\n'));
});

test('diff match: the size bounds allow one to three bytes per character and a BOM', () => {
  assert.deepEqual(
    [1, 2, 9, 10, 0].map((bytes) => sizeCanMatch(bytes, 2)),
    [false, true, true, false, false],
  );
});

// Reference values of cyrb53 with seed 0.
test('diff match: the hash is cyrb53', () => {
  assert.equal(textDigest('a').hash, (7929297801672961).toString(16));
  assert.equal(textDigest('b').hash, (8684336938537663).toString(16));
});

test('diff match: the same hash with another length does not match', () => {
  assert.equal(sameDigest({ length: 1, hash: 'a' }, { length: 2, hash: 'a' }), false);
});
