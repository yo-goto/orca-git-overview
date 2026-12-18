import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks');
});
afterAll(() => panel.close());

// The layout itself (where the box ends up after scrolling) needs a real browser: happy-dom only tells the styles.
const assertSticks = async (tab: string): Promise<void> => {
  await panel.pick('api');
  await panel.click(panel.document.querySelector(`button.tab[aria-label="${tab}"]`));
  const tools = panel.document.querySelector('.pane-repo > .pane-body .list-tools');
  assert.ok(tools, `${tab} has a search row in the scrolled body`);
  const style = panel.document.defaultView!.getComputedStyle(tools);
  assert.equal(style.position, 'sticky');
  assert.equal(Number.parseFloat(style.top), 0);
  assert.ok(tools.nextElementSibling, 'the list shares the parent of the box, so the box sticks to its end');
};

test('panel: the explorer search box sticks to the top of the scrolled tree', () => assertSticks('Explorer'));

test('panel: the bookmarks search box sticks to the top of the scrolled list', () => assertSticks('Bookmarks'));

test('panel: the changes search box sticks to the top of the scrolled changes', () => assertSticks('Changes'));

// happy-dom has no layout: the search box belongs `boxAt` px into the scrolled content, 8px below what precedes it,
// and reports the top of the pane instead while it is stuck there.
const layout = (boxAt: number): void => {
  const view = panel.document.defaultView!;
  view.HTMLElement.prototype.getBoundingClientRect = function (this: unknown) {
    const el = this as HTMLElement;
    if (el.classList.contains('pane-body')) return new view.DOMRect(0, 100, 300, 400);
    const scrolled = panel.document.querySelector('.pane-repo > .pane-body')?.scrollTop ?? 0;
    const natural = 100 - scrolled + boxAt;
    if (!el.classList.contains('list-tools')) return new view.DOMRect(0, natural - 36, 300, 28);
    return new view.DOMRect(0, el.style.position === 'static' ? natural : Math.max(100, natural), 300, 28);
  };
};

const body = (): HTMLElement => panel.document.querySelector<HTMLElement>('.pane-repo > .pane-body')!;
const box = (): HTMLInputElement => body().querySelector<HTMLInputElement>('.list-tools input')!;

const openScrolled = async (tab: string, scrollTop: number): Promise<void> => {
  await panel.pick('api');
  await panel.click(panel.document.querySelector(`button.tab[aria-label="${tab}"]`));
  if (box().value !== '') await panel.type(box(), '');
  body().scrollTop = scrollTop;
};

test('panel: a new query brings a scrolled list back to its start under the search box', async () => {
  layout(0);
  for (const tab of ['Explorer', 'Bookmarks']) {
    await openScrolled(tab, 300);
    await panel.type(box(), 'a');
    assert.equal(body().scrollTop, 0, tab);
  }
});

test('panel: a new query keeps what is above the search box scrolled away', async () => {
  layout(114);
  await openScrolled('Changes', 300);
  await panel.type(box(), 'a');
  assert.equal(body().scrollTop, 114);
});

test('panel: a new query does not move a list whose search box is not stuck yet', async () => {
  layout(114);
  await openScrolled('Changes', 50);
  await panel.type(box(), 'a');
  assert.equal(body().scrollTop, 50);
});

test('panel: a content search moves the list on Enter, not while typing', async () => {
  layout(0);
  await openScrolled('Explorer', 0);
  const toggle = 'button[aria-label="Search the contents of the files"]';
  await panel.click(body().querySelector(toggle));
  body().scrollTop = 300;
  await panel.type(box(), 'token');
  assert.equal(body().scrollTop, 300);
  const view = panel.document.defaultView!;
  box().dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter' }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(body().scrollTop, 0);
  await panel.click(body().querySelector(toggle));
});
