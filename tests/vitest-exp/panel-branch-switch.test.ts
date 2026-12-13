import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

const API = '/Users/dev/work/api';

let refuse = false;
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'branches', {
    'repo.switch': () =>
      refuse ? { ok: false, message: 'local changes would be overwritten' } : { ok: true, message: 'Now on main' },
  });
});
beforeEach(async () => {
  await panel.pick('api');
  panel.calls.length = 0;
});
after(() => panel.close());

const text = (): string => panel.document.body.textContent ?? '';
const branch = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.item')].find((i) => i.querySelector('.title')?.textContent === name) ?? null;
const button = (label: string): Element | null =>
  [...panel.document.querySelectorAll('.confirm button')].find((b) => b.textContent === label) ?? null;

test('branches: picking a branch asks before switching, and cancel does nothing', async () => {
  await panel.click(branch('main'));
  assert.match(text(), /Switch to main\?/);
  await panel.click(button('Cancel'));
  assert.doesNotMatch(text(), /Switch to main\?/);
  assert.deepEqual(panel.requests('repo.switch'), []);
});

test('branches: switching sends the branch, shows the result and rereads the repo', async () => {
  refuse = false;
  await panel.click(branch('main'));
  await panel.click(button('Switch'));
  assert.deepEqual(panel.requests('repo.switch'), [{ path: API, branch: 'main', remote: false }]);
  assert.match(text(), /Now on main/);
  assert.equal(panel.requests('repos.list').length, 1);
  assert.doesNotMatch(text(), /Switch to main\?/);
});

test('branches: a refused switch shows why and keeps asking', async () => {
  refuse = true;
  await panel.click(branch('main'));
  await panel.click(button('Switch'));
  assert.match(text(), /local changes would be overwritten/);
  assert.match(text(), /Switch to main\?/);
  assert.deepEqual(panel.requests('repos.list'), []);
});
