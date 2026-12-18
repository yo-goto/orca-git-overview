import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {}, { refreshSeconds: 1 });
});
afterAll(() => panel.close());

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const scans = (): number => panel.requests('repos.list').length;

test('panel: a hidden panel does not refresh by itself', async () => {
  await panel.setShown(false);
  const before = scans();
  await wait(2500);
  assert.equal(scans(), before);
});

test('panel: a refreshSeconds set to 0 while hidden stops the automatic refresh', async () => {
  await panel.setShown(false);
  panel.settings.refreshSeconds = 0;
  await panel.setShown(true);
  const before = scans();
  await wait(2500);
  assert.equal(scans(), before);
});

test('panel: hiding again while the settings are being read leaves the panel still', async () => {
  panel.settings.refreshSeconds = 1;
  await panel.setShown(false);
  const showing = panel.setShown(true);
  await panel.setShown(false);
  await showing;
  const before = scans();
  await wait(2500);
  assert.equal(scans(), before);
});
