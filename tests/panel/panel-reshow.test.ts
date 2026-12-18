import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes');
});
beforeEach(async () => {
  await panel.setShown(true);
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const scans = (): number => panel.requests('repos.list').length;
const fileIcon = (): boolean => panel.document.querySelector('.pane-repo img.ticon') !== null;

test('panel: a report that the panel is still shown reads nothing', async () => {
  await panel.setShown(true);
  assert.equal(scans(), 0);
});

test('panel: a panel shown again reads the repos again', async () => {
  await panel.setShown(false);
  assert.equal(scans(), 0);
  await panel.setShown(true);
  assert.equal(scans(), 1);
});

test('panel: a setting changed while the panel was hidden applies when it is shown again', async () => {
  await panel.pick('api');
  assert.equal(fileIcon(), false);
  await panel.setShown(false);
  panel.settings.fileIcons = 'material';
  await panel.setShown(true);
  assert.equal(fileIcon(), true);
});
