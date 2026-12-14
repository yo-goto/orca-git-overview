import assert from 'node:assert/strict';
import { test } from 'vitest';

import { failed, loaded, LOADING, reloading, type Remote } from '../../src/core/remote';

import { assertNever } from '../../src/panel/never';

const ready: Remote<number> = { type: 'ready', value: 1 };

test('reloading: a loaded value stays on screen while it reloads', () => {
  assert.deepEqual(reloading(ready), ready);
});

test('reloading: a failed or pending load shows loading again', () => {
  assert.deepEqual(reloading<number>({ type: 'failed', message: 'boom' }), LOADING);
  assert.deepEqual(reloading<number>(LOADING), LOADING);
});

test('loaded: the result replaces whatever was there', () => {
  assert.deepEqual(loaded(2), { type: 'ready', value: 2 });
});

test('failed: a first load that fails reports the error', () => {
  assert.deepEqual(failed<number>(LOADING, 'boom'), { type: 'failed', message: 'boom' });
  assert.deepEqual(failed<number>({ type: 'failed', message: 'old' }, 'boom'), { type: 'failed', message: 'boom' });
});

test('failed: a reload that fails keeps the loaded value', () => {
  assert.deepEqual(failed(ready, 'boom'), ready);
});

test('assertNever: throws when reached', () => {
  assert.throws(() => assertNever('x' as never));
});
