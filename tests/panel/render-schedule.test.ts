import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';

import { dispatch, dispatchQuietly, render, renderNow, setRenderer, S } from '../../src/panel/state';

let draws: string[] = [];
beforeEach(async () => {
  await Promise.resolve();
  setRenderer(() => draws.push(S.notice));
  draws = [];
});

test('a change is drawn without a render() call', async () => {
  dispatch({ type: 'notice', notice: 'a' });
  await Promise.resolve();
  assert.deepEqual(draws, ['a']);
});

test('the changes of one task are drawn once, with the last state', async () => {
  dispatch({ type: 'notice', notice: 'b' });
  dispatch({ type: 'notice', notice: 'c' });
  render();
  await Promise.resolve();
  assert.deepEqual(draws, ['c']);
});

test('a later change is drawn again', async () => {
  dispatch({ type: 'notice', notice: 'd' });
  await Promise.resolve();
  dispatch({ type: 'notice', notice: 'e' });
  await Promise.resolve();
  assert.deepEqual(draws, ['d', 'e']);
});

test('a quiet change is kept but not drawn', async () => {
  dispatchQuietly({ type: 'notice', notice: 'quiet' });
  await Promise.resolve();
  assert.deepEqual(draws, []);
  assert.equal(S.notice, 'quiet');
});

test('renderNow draws at once, and the pending draw does not repeat it', async () => {
  dispatch({ type: 'notice', notice: 'now' });
  renderNow();
  assert.deepEqual(draws, ['now']);
  await Promise.resolve();
  assert.deepEqual(draws, ['now']);
});
