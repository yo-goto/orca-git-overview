import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

let fail = true;
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.files': () => {
      if (fail) throw new Error('git status failed');
      return { files: [{ path: 'README.md', code: 'M', group: 'unstaged' }], total: 1 };
    },
  });
});
after(() => panel.close());

const tabBody = (): string => {
  let text = '';
  for (let el = panel.document.querySelector('.tabs')?.nextElementSibling; el; el = el.nextElementSibling)
    text += el.textContent ?? '';
  return text;
};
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
