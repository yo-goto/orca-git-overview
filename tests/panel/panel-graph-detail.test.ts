import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let mode: 'fail' | 'pending' | 'ready' = 'fail';
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph', {
    'commit.detail': () => {
      if (mode === 'pending') return new Promise(() => {});
      if (mode === 'ready')
        return { body: 'subject line\n\nwhy it changed', files: [{ path: 'src/auth/refresh.ts', statusLetter: 'M' }] };
      throw new Error('unknown revision zz');
    },
  });
});
afterAll(() => panel.close());

const text = (): string => panel.document.body.textContent ?? '';
const firstCommit = (): Element | null => panel.document.querySelector('.grow:not(.unc)');
const close = (): Promise<void> => panel.click(panel.document.querySelector('[aria-label="Close commit"]'));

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

test('graph: a commit shows the names of its branches and tags', async () => {
  await panel.pick('api');
  const names = (subject: string): string[] => {
    const rows = [...panel.document.querySelectorAll('.grow')];
    const found = rows.find((r) => r.querySelector('.gsub')?.textContent === subject);
    return [...(found?.querySelectorAll('.ref') ?? [])].map((e) => e.textContent ?? '');
  };
  assert.deepEqual(names("Merge branch 'fix/login-redirect'"), ['origin/main', 'main']);
  assert.deepEqual(names('refactor: split the auth module'), ['v1.2.0']);
});

test('graph: a picked commit shows its author, message and files', async () => {
  mode = 'ready';
  await panel.pick('api');
  await panel.click(firstCommit());
  const pane = panel.document.querySelector('.pane-commit > .pane-body');
  assert.match(pane?.textContent ?? '', /^Dev · /);
  const message = pane?.querySelector('details');
  assert.ok(message);
  assert.equal(message.querySelector('summary .stitle')?.textContent, 'subject line');
  assert.doesNotMatch(pane?.textContent ?? '', /why it changed/);
  message.open = true;
  message.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  assert.equal(message.querySelector('.cmsg')?.textContent, 'why it changed');
  assert.deepEqual(
    [...(pane?.querySelectorAll('.row .fname') ?? [])].map((e) => e.textContent),
    ['refresh.ts'],
  );
});
