import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(
    Window,
    'changes',
    { 'file.open': () => ({ opened: true }), 'file.diff.open': () => ({ opened: true }) },
    { changesClick: 'open', fileIcons: 'material' },
  );
});
beforeEach(async () => {
  await panel.pick('api');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const row = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.row')].find((i) => i.querySelector('.fname')?.textContent === name) ?? null;

test('panel: with changesClick = open, a click opens the file, and a deleted file still shows its diff', async () => {
  await panel.click(row('session.ts'));
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: API, file: 'src/auth/session.ts' }]);
  assert.deepEqual(panel.requests('file.diff.open'), []);
  await panel.click(row('cookie.ts'));
  assert.deepEqual(panel.requests('file.diff.open'), [
    { path: API, engine: 'plugin', file: 'src/legacy/cookie.ts', changeGroup: 'unstaged' },
  ]);
  assert.ok(row('session.ts')?.querySelector('button[aria-label="Show the diff in the panel"]'));
  assert.equal(row('session.ts')?.querySelector('button[aria-label="Open file"]') === null, true);
});

test('panel: with fileIcons = material, files and folders show theme icons', () => {
  assert.match(
    row('session.ts')?.querySelector('img.ticon')?.getAttribute('src') ?? '',
    /^data:image\/svg\+xml,%3Csvg/,
  );
  assert.ok(panel.document.querySelector('.pane-repo details.dir > summary img.ticon'));
});
