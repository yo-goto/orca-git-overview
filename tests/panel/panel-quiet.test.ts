// What the DOM already shows must not be rebuilt under the user's hands.
import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
let win: Window;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes');
  win = panel.document.defaultView as unknown as Window;
  await panel.pick('api');
});
afterAll(() => panel.close());

const find = (selector: string): HTMLElement => {
  const el = panel.document.querySelector<HTMLElement>(selector);
  assert.ok(el, selector);
  return el;
};

test('panel: typing a commit message keeps the same text box', async () => {
  const box = find('#commit-msg');
  await panel.type(box, 'feat: x');
  assert.ok(find('#commit-msg') === box, 'the element was rebuilt');
});

test('panel: typing in a search box during a Japanese conversion keeps the same input', async () => {
  const input = find('#q-changes') as HTMLInputElement;
  input.value = 'に';
  const composing = new win.Event('input', { bubbles: true });
  Object.defineProperty(composing, 'isComposing', { value: true });
  input.dispatchEvent(composing as unknown as Event);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(find('#q-changes') === input, 'the element was rebuilt');
  // The text is kept: the next redraw shows it.
  await panel.choose(find('.list-tools select'), 'name');
  const redrawn = find('#q-changes') as HTMLInputElement;
  assert.ok(redrawn !== input, 'not redrawn');
  assert.equal(redrawn.value, 'に');
  await panel.type(redrawn, '');
});

test('panel: moving a splitter with the keyboard keeps the splitter', async () => {
  const bar = find('.vsplit');
  bar.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }) as unknown as Event);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(find('.vsplit') === bar, 'the element was rebuilt');
});

test('panel: opening or closing a section keeps the section', async () => {
  const details = find('.pane-repo details') as HTMLDetailsElement;
  details.open = !details.open;
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(find('.pane-repo details') === details, 'the element was rebuilt');
});
