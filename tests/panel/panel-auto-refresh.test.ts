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

test('panel: a change of the Orca workspaces rereads the repos', async () => {
  const before = scans();
  panel.emit('workspace.changed');
  panel.emit('workspace.changed');
  await wait(500);
  assert.equal(scans(), before + 1);
});

test('panel: with refreshSeconds set, the repos are read again by themselves', async () => {
  const before = scans();
  await wait(2500);
  assert.ok(scans() >= before + 2, `${scans()} scans`);
});
