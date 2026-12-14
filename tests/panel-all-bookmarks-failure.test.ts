import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'all-bookmarks', {
    'repo.tree': (input) => {
      if ((input as { path: string }).path.endsWith('/web')) throw new Error('git ls-files exited with 128');
      return { paths: ['README.md'], dirs: [], total: 1 };
    },
  });
});
afterAll(() => panel.close());

test('all bookmarks: a repo that fails to load shows why under its heading, the others show their rows', () => {
  const headings = [...panel.document.querySelectorAll('.all-bookmarks-body > .list > details')];
  const [api, web] = headings;
  assert.equal(web?.querySelector('.notice.err')?.textContent, 'Files: git ls-files exited with 128');
  assert.equal(api?.querySelector('.notice.err'), null);
  assert.equal(api?.querySelector('.row .fname')?.textContent, 'README.md');
});
