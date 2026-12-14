import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.undoCommit': () => ({ ok: true, message: 'feat: undone' }),
  });
});
beforeEach(() => {
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const button = (scope: string, label: string): Element | null =>
  [...panel.document.querySelectorAll(`${scope} button`)].find((b) => b.textContent === label) ?? null;
const undoButton = (): Element | null =>
  panel.document.querySelector('.commit-actions button[aria-label="Undo the last commit and keep its changes staged"]');
const confirm = (): Element | null => panel.document.querySelector('.commit-box .confirm');
const commitBox = (): HTMLTextAreaElement | null => panel.document.querySelector('#commit-msg');

test('panel: undo asks first, naming the commit, and cancelling sends nothing', async () => {
  await panel.pick('api');
  await panel.click(undoButton());
  assert.match(confirm()?.textContent ?? '', /feat: refresh tokens before they expire/);
  assert.doesNotMatch(confirm()?.textContent ?? '', /force push/, 'the commit is ahead of the upstream');
  await panel.click(button('.commit-box .confirm', 'Cancel'));
  assert.equal(confirm(), null);
  assert.deepEqual(panel.requests('repo.undoCommit'), []);
});

test('panel: the confirmed undo puts the message back in the box and rereads the repo', async () => {
  await panel.pick('api');
  await panel.click(undoButton());
  await panel.click(button('.commit-box .confirm', 'Undo Commit'));
  assert.deepEqual(panel.requests('repo.undoCommit'), [{ path: API }]);
  assert.deepEqual(panel.requests('repo.status'), [{ path: API }]);
  assert.equal(commitBox()?.value, 'feat: undone');
  assert.equal(confirm(), null);
});

test('panel: undo warns when the commit may already be pushed', async () => {
  await panel.pick('web');
  await panel.click(undoButton());
  assert.match(confirm()?.textContent ?? '', /origin\/main.*force push/);
});
