import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

// The limit of DESIGN.md, "Row buttons and context menus".
const MAX_ROW_BUTTONS = 4;

// Staged and unstaged at once gives a row both stage buttons: the most it can show.
const FILES: readonly ChangedFile[] = ['README.md', 'src/auth/session.ts', 'src/gone.ts'].flatMap((path) =>
  (['staged', 'unstaged'] as const).map((changeGroup) => ({ path, changeGroup, statusLetter: 'M' })),
);

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', { 'repo.files': () => ({ files: FILES, total: FILES.length }) });
  await panel.pick('api');
});
afterAll(() => panel.close());

const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;

/** The most buttons on any file or folder row of the shown tab, with every folder open. */
const mostButtons = (): number => {
  for (let closed = body().querySelectorAll('details:not([open])'); closed.length > 0;) {
    for (const d of closed) {
      (d as HTMLDetailsElement).open = true;
      d.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
    }
    closed = body().querySelectorAll('details:not([open])');
  }
  const rows = body().querySelectorAll('.row[data-key^="file:"], .row.missing, details.dir');
  assert.ok(rows.length > 0, 'the tab lists rows');
  return Math.max(
    ...[...rows].map((r) => r.querySelectorAll(':scope > .title > button, :scope > summary button').length),
  );
};

const open = async (tab: string): Promise<void> => {
  await panel.click(panel.document.querySelector(`button.tab[aria-label="${tab}"]`));
};

for (const tab of ['Explorer', 'Bookmarks', 'Changes']) {
  test(`panel: no file or folder row of ${tab} has more than four buttons`, async () => {
    await open(tab);
    if (tab === 'Changes') await panel.click(body().querySelector('button[aria-label="Tree by folder"]'));
    const most = mostButtons();
    assert.ok(most <= MAX_ROW_BUTTONS, `${most} buttons on a row`);
    // Guards the check itself: the rows it counts do carry buttons.
    assert.ok(most >= 3, `only ${most} buttons found`);
  });
}
