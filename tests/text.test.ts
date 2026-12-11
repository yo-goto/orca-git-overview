import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nonEmpty } from '../core/text';

test('nonEmpty: an empty or missing string becomes undefined, so ?? can fall through it', () => {
  assert.equal(nonEmpty('a'), 'a');
  assert.equal(nonEmpty(' '), ' ');
  assert.equal(nonEmpty(''), undefined);
  assert.equal(nonEmpty(undefined), undefined);
  assert.equal(nonEmpty(null), undefined);
  assert.equal(nonEmpty('') ?? nonEmpty('b') ?? 'c', 'b');
});
