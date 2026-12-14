import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let fail = true;
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.files': () => {
      if (fail) throw new Error('git status failed');
      return { files: [{ path: 'README.md', statusLetter: 'M', changeGroup: 'unstaged' }], total: 1 };
    },
  });
});
afterAll(() => panel.close());

const tabBody = (): string => panel.document.querySelector('.pane-repo > .pane-body')?.textContent ?? '';
const rescan = (): Promise<void> => panel.click(panel.document.querySelector('.ico-btn[aria-label^="Refresh"]'));

test('changes: a failed file list shows the error instead of "No changes"', async () => {
  fail = true;
  await panel.pick('api');
  assert.match(tabBody(), /git status failed/);
  assert.doesNotMatch(tabBody(), /No changes|Loading/);
});

test('changes: a failed rescan keeps the files on screen and reports the error', async () => {
  fail = false;
  await panel.pick('api');
  assert.match(tabBody(), /README\.md/);
  fail = true;
  await rescan();
  assert.match(tabBody(), /README\.md/);
  assert.match(panel.document.body.textContent ?? '', /git status failed/);
});
