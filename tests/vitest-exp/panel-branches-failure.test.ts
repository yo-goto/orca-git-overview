import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

let mode: 'fail' | 'empty' | 'hang' = 'fail';
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'branches', {
    'repo.branches': () => {
      if (mode === 'fail') throw new Error('git branch failed');
      if (mode === 'hang') return new Promise(() => {});
      return { branches: [] };
    },
  });
});
after(() => panel.close());

const tabBody = (): string => {
  let text = '';
  for (let el = panel.document.querySelector('.tabs')?.nextElementSibling; el; el = el.nextElementSibling)
    text += el.textContent ?? '';
  return text;
};

test('branches: a failed branch list shows the error in the tab', async () => {
  mode = 'fail';
  await panel.pick('api');
  assert.match(tabBody(), /git branch failed/);
  assert.doesNotMatch(tabBody(), /Local|Loading/);
});

test('branches: a pending branch list says it is loading', async () => {
  mode = 'hang';
  await panel.pick('web');
  assert.match(tabBody(), /Loading/);
  assert.doesNotMatch(tabBody(), /Local/);
});

test('branches: an empty branch list shows the sections without an error', async () => {
  mode = 'empty';
  await panel.pick('api');
  assert.match(tabBody(), /Local/);
  assert.doesNotMatch(tabBody(), /Loading|failed/);
});
