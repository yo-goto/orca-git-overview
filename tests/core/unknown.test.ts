import assert from 'node:assert/strict';
import { test } from 'vitest';

import { errorMessage, errorText, only } from '../../src/core/unknown';

test('errorMessage: the message of an error, otherwise the value as text', () => {
  assert.equal(errorMessage(new Error('boom')), 'boom');
  assert.equal(errorMessage({ message: 'plain object' }), 'plain object');
  assert.equal(errorMessage('text'), 'text');
  assert.equal(errorMessage(null), 'null');
});

test('errorText: only string fields of an object', () => {
  assert.equal(errorText({ stderr: 'fatal' }, 'stderr'), 'fatal');
  assert.equal(errorText({ stderr: 1 }, 'stderr'), undefined);
  assert.equal(errorText(undefined, 'stderr'), undefined);
});

test('only: the single element of a list of one', () => {
  assert.equal(only(['a']), 'a');
  assert.equal(only([]), undefined);
  assert.equal(only(['a', 'b']), undefined);
});
