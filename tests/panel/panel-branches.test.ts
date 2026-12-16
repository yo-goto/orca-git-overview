import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'branches');
});
beforeEach(async () => {
  await panel.pick('api');
  await panel.click(panel.document.querySelector('.tab[data-tab="branches"]'));
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const showInGraph = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.row')]
    .find((r) => r.querySelector('.bname')?.textContent === name)
    ?.querySelector('[aria-label="Show in Graph"]') ?? null;
const shownTab = (): string | undefined => panel.document.querySelector<HTMLElement>('.tab.on')?.dataset.tab;
const filter = (): HTMLSelectElement | null => panel.document.querySelector('select[title="Branch to show"]');
// Read from the attribute: happy-dom does not apply it to `select.value`
const shownFilter = (): string | undefined => filter()?.querySelector('option[selected]')?.textContent ?? undefined;
const requestedBranches = (): unknown[] => panel.requests('repo.graph').map((r) => (r as { branch?: string }).branch);

test('panel: opening a branch in Graph selects the Graph tab with that branch', async () => {
  await panel.click(showInGraph('main'));
  assert.equal(shownTab(), 'graph');
  assert.deepEqual(requestedBranches(), ['main']);
  assert.equal(shownFilter(), 'main');
  assert.doesNotMatch(panel.document.body.textContent ?? '', /Switch to main\?/);
});

test('panel: opening a remote branch in Graph asks for its full ref and names it in the selector', async () => {
  const remoteSection = [...panel.document.querySelectorAll('summary')].find(
    (s) => s.querySelector('.stitle')?.textContent === 'Remote',
  );
  await panel.click(remoteSection ?? null);
  await panel.click(showInGraph('origin/main'));
  assert.equal(shownTab(), 'graph');
  assert.deepEqual(requestedBranches(), ['refs/remotes/origin/main']);
  assert.equal(shownFilter(), 'origin/main');
  assert.deepEqual(panel.requests('repo.switch'), []);
});

test('panel: opening a branch in Graph replaces the branch the graph was showing', async () => {
  await panel.click(showInGraph('main'));
  await panel.click(panel.document.querySelector('.tab[data-tab="branches"]'));
  panel.calls.length = 0;
  await panel.click(showInGraph('fix/login-redirect'));
  assert.deepEqual(requestedBranches(), ['fix/login-redirect']);
  assert.equal(shownFilter(), 'fix/login-redirect');
});
