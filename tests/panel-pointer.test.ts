import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
let win: typeof globalThis;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph');
  win = panel.document.defaultView as unknown as typeof globalThis;
  await panel.pick('api');
  await panel.click(panel.document.querySelector('.grow:not(.unc)'));
});
afterAll(() => panel.close());

const el = (selector: string): HTMLElement => {
  const found = panel.document.querySelector<HTMLElement>(selector);
  assert.ok(found, selector);
  return found;
};
const fire = (target: Element, event: unknown): void => {
  target.dispatchEvent(event as Event);
};
const paneRatio = (): number => Number(panel.storage.get('paneR'));
const near = (actual: number, expected: number): void => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);

test('splitter: the arrow keys move the divider and remember it', () => {
  const bar = el('.pane-repo + .vsplit');
  const list = el('.pane-repo');
  fire(bar, new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const down = paneRatio();
  near(Number(list.style.flexGrow), down);
  fire(bar, new win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  near(paneRatio(), down - 0.05);
});

test('splitter: dragging resizes list and detail, and saves on release', () => {
  const bar = el('.pane-repo + .vsplit');
  const list = el('.pane-repo');
  const detail = el('.pane-commit');
  for (const pane of [list, detail]) Object.defineProperty(pane, 'offsetHeight', { value: 300 });
  Object.defineProperty(bar, 'setPointerCapture', { value: () => undefined });
  const saved = paneRatio();

  fire(bar, new win.PointerEvent('pointerdown', { clientY: 100, bubbles: true }));
  fire(bar, new win.PointerEvent('pointermove', { clientY: 160, bubbles: true }));
  near(Number(list.style.flexGrow), 0.6);
  near(Number(detail.style.flexGrow), 0.4);
  assert.equal(paneRatio(), saved);
  fire(bar, new win.PointerEvent('pointerup', { clientY: 160, bubbles: true }));
  near(paneRatio(), 0.6);

  fire(bar, new win.PointerEvent('pointermove', { clientY: 10, bubbles: true }));
  near(Number(list.style.flexGrow), 0.6);
});

test('tooltip: hovering a control shows its title after a moment, and leaving hides it', async () => {
  const bar = el('.pane-repo + .vsplit');
  const label = bar.getAttribute('title');
  const tip = el('.tip');
  fire(bar, new win.MouseEvent('mouseover', { bubbles: true }));
  assert.equal(bar.getAttribute('title'), null, 'no second, native tooltip');
  assert.notEqual(tip.style.display, 'block');
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(tip.style.display, 'block');
  assert.equal(tip.textContent, label);
  fire(bar, new win.MouseEvent('mouseout', { bubbles: true }));
  assert.equal(tip.style.display, 'none');
});
