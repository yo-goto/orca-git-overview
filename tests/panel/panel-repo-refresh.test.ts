import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes');
});
afterAll(() => panel.close());
beforeEach(async () => {
  await panel.pick('api');
  panel.calls.length = 0;
});

const button = (label: string): Element | null => panel.document.querySelector(`button[aria-label="${label}"]`);
const paths = (name: string): unknown[] => panel.requests(name).map((input) => (input as { path: string }).path);

test('panel: Refresh in the Details header reads only the selected repo', async () => {
  await panel.click(button('Refresh this repo'));
  const [path] = paths('repo.status');
  assert.match(String(path), /api$/);
  assert.deepEqual(paths('repo.status'), [path]);
  assert.deepEqual(paths('repo.files'), [path]);
  assert.deepEqual(paths('repo.branches'), [path]);
  assert.equal(panel.requests('repos.list').length, 0);
});

test('panel: Refresh all repos reads the branches of the selected repo again', async () => {
  await panel.click(button('Refresh all repos'));
  assert.equal(panel.requests('repos.list').length, 1);
  assert.equal(panel.requests('repo.branches').length, 1);
});

test('panel: the Details header shows its buttons only while the pane is open', async () => {
  const buttons = (): number => panel.document.querySelectorAll('.pane-repo .pane-head .btn').length;
  const toggle = (): Element | null => panel.document.querySelector('.pane-repo .pane-toggle');
  assert.equal(buttons(), 2);
  await panel.click(toggle());
  assert.equal(buttons(), 0);
  await panel.click(toggle());
  assert.equal(buttons(), 2);
});
