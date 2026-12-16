import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test, vi } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const scan = SCENARIOS.graph.handlers['repos.list']!();

let workspaceId = 'a';
// While held, a scan does not answer: each one is released by hand, with the workspace it started in
let held = false;
const waiting: (() => void)[] = [];
const list = (): unknown => {
  const answer = { ...scan, workspaceId };
  return held ? new Promise((resolve) => waiting.push(() => resolve(answer))) : answer;
};

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph', {
    'repos.list': list,
    'workspace.active': () => ({ workspaceId }),
  });
});
afterAll(() => panel.close());

const $ = (selector: string): HTMLElement | null => panel.document.querySelector(selector);
const shownRepo = (): string | undefined => $('.pane-repo .pane-path bdi')?.textContent ?? undefined;
const shownTab = (): string | undefined => $('button.tab.on')?.getAttribute('aria-label') ?? undefined;
const tab = (label: string) => panel.click($(`button.tab[aria-label="${label}"]`));
const pause = (ms = 450): Promise<unknown> => new Promise((r) => setTimeout(r, ms));
const switchTo = async (id: string): Promise<void> => {
  workspaceId = id;
  panel.emit('workspace.changed');
  await pause();
};
const release = async (): Promise<void> => {
  held = false;
  for (const done of waiting.splice(0)) done();
  await pause();
};

test('panel: a workspace seen before is shown while the repos are still being scanned', async () => {
  await panel.pick('api');
  await tab('Explorer');
  await switchTo('b');
  await panel.pick('web');
  await tab('Graph');

  held = true;
  panel.calls.length = 0;
  await switchTo('a');
  assert.equal(shownRepo(), 'api');
  assert.equal(shownTab(), 'Explorer');
  // The tree read before is on screen
  assert.ok(panel.document.querySelector('.pane-repo .pane-body .row'));

  panel.calls.length = 0;
  await release();
  assert.equal(shownRepo(), 'api');
  assert.equal(panel.requests('repo.tree').length, 1);
});

test('panel: a scan started before the switch does not bring the old workspace back', async () => {
  held = true;
  await panel.click($('button[aria-label="Refresh all repos"]'));
  await switchTo('b');
  assert.equal(shownRepo(), 'web');
  const [old, ...later] = waiting.splice(0);
  old!();
  await vi.waitFor(() => assert.ok(waiting.length + later.length > 0));
  assert.equal(shownRepo(), 'web');
  waiting.push(...later);
  await release();
  assert.equal(shownRepo(), 'web');
});

test('panel: an id that comes with the change shows the workspace without asking for it', async () => {
  held = true;
  panel.calls.length = 0;
  workspaceId = 'a';
  panel.emit('workspace.changed', { context: { workspaceId: 'a' } });
  await pause(50);
  assert.equal(shownRepo(), 'api');
  assert.equal(panel.requests('workspace.active').length, 0);
  await release();
});

test('panel: an id that is not remembered is asked for', async () => {
  panel.calls.length = 0;
  workspaceId = 'b';
  panel.emit('workspace.changed', { context: { workspaceId: 'identity:other' } });
  await pause();
  assert.equal(panel.requests('workspace.active').length, 1);
  assert.equal(shownRepo(), 'web');
});
