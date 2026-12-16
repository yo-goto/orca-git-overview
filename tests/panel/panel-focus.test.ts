// The focus must survive a redraw, which rebuilds every element.
import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
let win: Window;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.files': () => ({
      files: [
        { path: 'src/shared.ts', statusLetter: 'M', changeGroup: 'staged' },
        { path: 'src/shared.ts', statusLetter: 'M', changeGroup: 'unstaged' },
      ],
      total: 2,
    }),
  });
  win = panel.document.defaultView as unknown as Window;
  await panel.pick('api');
});
afterAll(() => panel.close());

const repoRow = (name: string): HTMLElement => {
  const row = [...panel.document.querySelectorAll<HTMLElement>('.row.repo')].find(
    (r) => r.querySelector('.fname')?.textContent === name,
  );
  assert.ok(row, name);
  return row;
};

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

test('panel: focus stays on a repo row after selecting it with Enter', async () => {
  const other = [...panel.document.querySelectorAll<HTMLElement>('.row.repo')]
    .map((r) => r.querySelector('.fname')?.textContent ?? '')
    .find((n) => n !== 'api');
  assert.ok(other !== undefined);
  const before = repoRow(other);
  before.focus();
  before.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }) as unknown as Event);
  await settle();
  const after = repoRow(other);
  assert.ok(after !== before, 'the row was not rebuilt');
  assert.ok(panel.document.activeElement === after, 'the focus left the row');
});

test('panel: a text field keeps its focus and selection across a redraw', async () => {
  await panel.pick('api');
  const box = panel.document.querySelector<HTMLTextAreaElement>('#commit-msg');
  assert.ok(box);
  await panel.type(box, 'feat: x');
  box.focus();
  box.setSelectionRange(2, 5);
  await panel.choose(panel.document.querySelector('.list-tools select'), 'name');
  const again = panel.document.querySelector<HTMLTextAreaElement>('#commit-msg');
  assert.ok(again && again !== box, 'not redrawn');
  assert.ok(panel.document.activeElement === again, 'the focus left the text field');
  assert.deepEqual([again.selectionStart, again.selectionEnd], [2, 5]);
});

test('panel: a vanished focused element leaves the focus alone', async () => {
  await panel.pick('api');
  const file = panel.document.querySelector<HTMLElement>('.pane-repo .list .row');
  assert.ok(file);
  file.focus();
  assert.ok(panel.document.activeElement === file);
  const focused: EventTarget[] = [];
  const recordFocus = (event: Event): void => {
    if (event.target) focused.push(event.target);
  };
  panel.document.addEventListener('focusin', recordFocus);
  await panel.click(panel.document.querySelector('.tabs button[aria-label="Graph"]'));
  panel.document.removeEventListener('focusin', recordFocus);
  assert.ok(!file.isConnected, 'the focused row must disappear');
  assert.equal(focused.length, 0, 'the redraw must not focus another element');
  const now = panel.document.activeElement;
  assert.ok(
    !(now instanceof HTMLElement && now.dataset.key?.startsWith('file:') === true),
    'the focus moved to another row',
  );
});

test('panel: a file in two change groups keeps focus in its own group', async () => {
  await panel.pick('api');
  await panel.click(panel.document.querySelector('.tabs button[aria-label="Changes"]'));
  const rows = (): HTMLElement[] => [...panel.document.querySelectorAll<HTMLElement>('.pane-repo .list .row')];
  assert.equal(rows().length, 2);
  const before = rows()[1];
  assert.ok(before);
  before.focus();
  await panel.choose(panel.document.querySelector('.list-tools select'), 'path');
  const after = rows()[1];
  assert.ok(after && after !== before);
  assert.ok(panel.document.activeElement === after, 'the focus moved to the other change group');
});
