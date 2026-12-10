import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Window } from 'happy-dom';
import { mountPanel, type MountedPanel } from './panel-harness';

let mode: 'fail' | 'pending' = 'fail';
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'graph', {
    'commit.detail': () => {
      if (mode === 'pending') return new Promise(() => {});
      throw new Error('unknown revision zz');
    },
  });
});
after(() => panel.close());

const text = (): string => panel.document.body.textContent ?? '';
const firstCommit = (): Element | null => panel.document.querySelector('.grow:not(.unc)');
const close = (): Promise<void> => panel.click(panel.document.querySelector('[aria-label="Close detail"]'));

test('graph: a failed commit detail shows the error, and closing it clears the error', async () => {
  mode = 'fail';
  await panel.pick('api');
  await panel.click(firstCommit());
  assert.match(text(), /Commit: unknown revision zz/);
  await close();
  assert.doesNotMatch(text(), /Commit: unknown revision zz/);
});

test('graph: closing a commit that is still loading clears the loading text', async () => {
  mode = 'pending';
  await panel.pick('api');
  await panel.click(firstCommit());
  assert.match(text(), /Loading commit/);
  await close();
  assert.doesNotMatch(text(), /Loading commit/);
});
