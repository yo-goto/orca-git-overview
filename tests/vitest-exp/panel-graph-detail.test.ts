import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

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

test('graph: the current branch option names the checked out branch and loads only its history', async () => {
  await panel.pick('api');
  panel.calls.length = 0;
  const select = panel.document.querySelector('select[title="Branch to show"]');
  const option = [...(select?.querySelectorAll('option') ?? [])].find((o) => /Current/.test(o.textContent ?? ''));
  assert.equal(option?.textContent, 'Current (feat/auth-refresh)');
  await panel.choose(select, option.value);
  assert.deepEqual(
    panel.requests('repo.graph').map((r) => (r as { branch?: string }).branch),
    ['HEAD'],
  );
  assert.ok(panel.document.querySelector('.grow.unc'));
});

test('graph: opening a repository shows the current branch by default', async () => {
  await panel.pick('web');
  panel.calls.length = 0;
  await panel.pick('api');
  assert.deepEqual(
    panel.requests('repo.graph').map((r) => (r as { branch?: string }).branch),
    ['HEAD'],
  );
  const select = panel.document.querySelector<HTMLSelectElement>('select[title="Branch to show"]');
  assert.equal(select?.selectedOptions[0]?.textContent, 'Current (feat/auth-refresh)');
});
