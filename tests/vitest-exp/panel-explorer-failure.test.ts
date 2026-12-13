import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

let fail = true;
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'explorer', {
    'repo.tree': () => {
      if (fail) throw new Error('git ls-files failed');
      return { paths: ['README.md'], dirs: [], total: 1 };
    },
  });
});
after(() => panel.close());

const tabBody = (): string => panel.document.querySelector('.tabs')?.nextElementSibling?.textContent ?? '';
const tab = (label: string): Element | null => panel.document.querySelector(`button.tab[aria-label="${label}"]`);

test('explorer: a failed file list shows the error instead of loading', async () => {
  fail = true;
  await panel.pick('api');
  assert.match(tabBody(), /git ls-files failed/);
  assert.doesNotMatch(tabBody(), /Loading/);
});

test('explorer: coming back to the tab retries the file list', async () => {
  fail = true;
  await panel.pick('api');
  fail = false;
  await panel.click(tab('Changes'));
  await panel.click(tab('Explorer'));
  assert.match(tabBody(), /README\.md/);
  assert.doesNotMatch(tabBody(), /git ls-files failed/);
});

test('explorer: a failed reload keeps the files on screen and reports the error', async () => {
  fail = false;
  await panel.pick('api');
  fail = true;
  await panel.click(tab('Changes'));
  await panel.click(tab('Explorer'));
  assert.match(tabBody(), /README\.md/);
  assert.match(panel.document.body.textContent ?? '', /git ls-files failed/);
});
