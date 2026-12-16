import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

let refusal: string | undefined;
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'file.diff.open': () => ({ opened: true }),
    'repo.commit': () => (refusal === undefined ? { ok: true } : { ok: false, error: refusal }),
  });
});
beforeEach(async () => {
  refusal = undefined;
  await panel.pick('api');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const row = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.row')].find((i) => i.querySelector('.fname')?.textContent === name) ?? null;
const box = (): HTMLTextAreaElement => panel.document.querySelector('#commit-msg')!;
const press = async (init: { key: string; metaKey?: boolean; ctrlKey?: boolean }): Promise<void> => {
  const KeyboardEvent = panel.document.defaultView!.KeyboardEvent;
  box().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

test('panel: clicking a changed file opens its diff in an editor tab', async () => {
  await panel.click(row('session.ts'));
  await panel.click(row('cookie.ts'));
  assert.deepEqual(panel.requests('file.diff.open'), [
    { path: API, engine: 'plugin', file: 'src/auth/session.ts', changeGroup: 'unstaged' },
    { path: API, engine: 'plugin', file: 'src/legacy/cookie.ts', changeGroup: 'unstaged' },
  ]);
  assert.deepEqual(panel.requests('file.open'), []);
});

test('panel: Cmd+Enter or Ctrl+Enter in the message box commits, Enter alone does not', async () => {
  await panel.type(box(), 'feat: one');
  await press({ key: 'Enter' });
  assert.deepEqual(panel.requests('repo.commit'), []);
  await press({ key: 'Enter', metaKey: true });
  await panel.type(box(), 'feat: two');
  await press({ key: 'Enter', ctrlKey: true });
  assert.deepEqual(panel.requests('repo.commit'), [
    { path: API, message: 'feat: one' },
    { path: API, message: 'feat: two' },
  ]);
});

test('panel: the draft message stays with its repo until a commit succeeds', async () => {
  refusal = 'blocked by hook';
  await panel.type(box(), 'feat: draft');
  await press({ key: 'Enter', metaKey: true });
  assert.equal(box().value, 'feat: draft');
  await panel.pick('web');
  assert.equal(box().value, '');
  await panel.pick('api');
  assert.equal(box().value, 'feat: draft');
  refusal = undefined;
  await press({ key: 'Enter', metaKey: true });
  assert.equal(box().value, '');
});

test('panel: each changed file shows its status letter', () => {
  const letter = (name: string): string | null | undefined => row(name)?.querySelector('.status-letter')?.textContent;
  assert.deepEqual(['refresh.ts', 'token.test.ts', 'cookie.ts', 'auth.md'].map(letter), ['M', 'A', 'D', '?']);
});
