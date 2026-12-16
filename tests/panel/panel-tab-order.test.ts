import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'tab-order');
});
afterAll(() => panel.close());
const tab = (id: string): HTMLButtonElement => {
  const el = panel.document.querySelector<HTMLButtonElement>(`.tab[data-tab="${id}"]`);
  assert.ok(el);
  return el;
};
const order = () => [...panel.document.querySelectorAll<HTMLButtonElement>('.tab')].map((el) => el.dataset.tab);
const key = (id: string, name: string, altKey = true) => {
  tab(id).focus();
  tab(id).dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: name, altKey, bubbles: true }));
};

test('tabs: restores saved order and keyboard reordering preserves selection, content and focus', async () => {
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes', 'pr']);
  const selected = panel.document.querySelector('.tab.on')?.getAttribute('data-tab');
  const content = panel.document.querySelector('.pane-repo > .pane-body')?.textContent;
  panel.calls.length = 0;
  key('bookmarks', 'ArrowLeft');
  assert.deepEqual(order(), ['graph', 'explorer', 'bookmarks', 'branches', 'changes', 'pr']);
  assert.deepEqual(panel.storage.get('tabOrder'), order());
  assert.equal(panel.document.activeElement, tab('bookmarks'));
  assert.equal(panel.document.querySelector('.tab.on')?.getAttribute('data-tab'), selected);
  assert.equal(panel.document.querySelector('.pane-repo > .pane-body')?.textContent, content);
  assert.deepEqual(panel.calls, []);
  key('bookmarks', 'ArrowRight');
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes', 'pr']);
  key('graph', 'ArrowLeft');
  key('pr', 'ArrowRight');
  key('graph', 'ArrowRight', false);
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes', 'pr']);
  await panel.pick('web');
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes', 'pr']);
});

test('tabs: drag and drop moves a tab and ignores unrelated drops', () => {
  const win = panel.document.defaultView!;
  const drag = (type: string, dataTransfer: DataTransfer) =>
    Object.assign(new win.Event(type, { cancelable: true }), { dataTransfer });
  const data = new win.DataTransfer();
  let image: Element | undefined;
  data.setDragImage = (element) => {
    image = element;
  };
  tab('changes').dispatchEvent(drag('dragstart', data));
  assert.equal(data.effectAllowed, 'move');
  assert.ok(image);
  assert.ok(image.classList.contains('tab-drag-preview'));
  assert.equal(image.textContent, 'Changes');
  assert.notEqual(image.querySelector('svg'), null);
  assert.equal(image.getAttribute('aria-hidden'), 'true');
  assert.equal(panel.document.querySelectorAll('.tab-drag-preview').length, 1);
  const over = drag('dragover', data);
  tab('graph').dispatchEvent(over);
  assert.equal(over.defaultPrevented, true);
  tab('graph').dispatchEvent(drag('drop', data));
  assert.deepEqual(order(), ['changes', 'graph', 'explorer', 'branches', 'bookmarks', 'pr']);
  assert.deepEqual(panel.storage.get('tabOrder'), order());
  assert.equal(panel.document.querySelector('.tab-drag-preview'), null);
  const foreign = new win.DataTransfer();
  foreign.setData('text/plain', 'graph');
  const unrelated = drag('dragover', foreign);
  tab('bookmarks').dispatchEvent(unrelated);
  assert.equal(unrelated.defaultPrevented, false);
  tab('bookmarks').dispatchEvent(drag('drop', foreign));
  assert.deepEqual(order(), ['changes', 'graph', 'explorer', 'branches', 'bookmarks', 'pr']);
});

test('tabs: ending a drag without a drop removes its preview and leaves the order unchanged', () => {
  const win = panel.document.defaultView!;
  const before = order();
  const button = tab('graph');
  button.dispatchEvent(Object.assign(new win.Event('dragstart'), { dataTransfer: new win.DataTransfer() }));
  assert.ok(panel.document.querySelector('.tab-drag-preview'));
  button.dispatchEvent(new win.Event('dragend'));
  assert.equal(panel.document.querySelector('.tab-drag-preview'), null);
  assert.deepEqual(order(), before);
});

test('tabs: drop marker shows the resulting insertion edge and clears when leaving or cancelling', () => {
  const win = panel.document.defaultView!;
  const drag = (type: string, dataTransfer: DataTransfer, relatedTarget: EventTarget | null = null) =>
    Object.assign(new win.Event(type, { cancelable: true, bubbles: true }), { dataTransfer, relatedTarget });
  const data = new win.DataTransfer();
  const before = order();
  const saved = panel.storage.get('tabOrder');
  const source = tab('graph');
  source.dispatchEvent(drag('dragstart', data));
  // Drag data cannot be read during dragover in a real browser.
  const protectedData = new win.DataTransfer();
  protectedData.setData('application/x-repo-deck-tab', '');
  tab('bookmarks').dispatchEvent(drag('dragover', protectedData));
  assert.equal(tab('bookmarks').dataset.dropSide, 'after');
  assert.equal(panel.document.querySelectorAll('[data-drop-side]').length, 1);
  assert.deepEqual(order(), before);
  assert.deepEqual(panel.storage.get('tabOrder'), saved);
  tab('bookmarks').dispatchEvent(drag('dragleave', protectedData, tab('bookmarks').querySelector('svg')));
  assert.equal(tab('bookmarks').dataset.dropSide, 'after');
  tab('bookmarks').dispatchEvent(drag('dragleave', protectedData));
  assert.equal(panel.document.querySelector('[data-drop-side]'), null);
  tab('changes').dispatchEvent(drag('dragover', protectedData));
  assert.equal(tab('changes').dataset.dropSide, 'before');
  source.dispatchEvent(drag('dragover', protectedData));
  assert.equal(panel.document.querySelector('[data-drop-side]'), null);
  tab('bookmarks').dispatchEvent(drag('dragover', protectedData));
  const foreign = new win.DataTransfer();
  foreign.setData('text/plain', 'graph');
  tab('bookmarks').dispatchEvent(drag('dragover', foreign));
  assert.equal(panel.document.querySelector('[data-drop-side]'), null);
  tab('bookmarks').dispatchEvent(drag('dragover', protectedData));
  source.dispatchEvent(drag('dragend', data));
  assert.equal(panel.document.querySelector('[data-drop-side]'), null);
  assert.deepEqual(order(), before);
  assert.deepEqual(panel.storage.get('tabOrder'), saved);
});

test('tabs: dropping at the marker uses its insertion edge and removes drag feedback', () => {
  const win = panel.document.defaultView!;
  const data = new win.DataTransfer();
  const drag = (type: string) => Object.assign(new win.Event(type, { cancelable: true }), { dataTransfer: data });
  tab('changes').dispatchEvent(drag('dragstart'));
  tab('bookmarks').dispatchEvent(drag('dragover'));
  assert.equal(tab('bookmarks').dataset.dropSide, 'after');
  tab('bookmarks').dispatchEvent(drag('drop'));
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes', 'pr']);
  assert.equal(panel.document.querySelector('[data-drop-side]'), null);
  assert.equal(panel.document.querySelector('[data-dragging]'), null);
});
