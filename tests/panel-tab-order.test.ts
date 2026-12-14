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
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes']);
  const selected = panel.document.querySelector('.tab.on')?.getAttribute('data-tab');
  const content = panel.document.querySelector('.pane-repo > .pane-body')?.textContent;
  panel.calls.length = 0;
  key('bookmarks', 'ArrowLeft');
  assert.deepEqual(order(), ['graph', 'explorer', 'bookmarks', 'branches', 'changes']);
  assert.deepEqual(panel.storage.get('tabOrder'), order());
  assert.equal(panel.document.activeElement, tab('bookmarks'));
  assert.equal(panel.document.querySelector('.tab.on')?.getAttribute('data-tab'), selected);
  assert.equal(panel.document.querySelector('.pane-repo > .pane-body')?.textContent, content);
  assert.deepEqual(panel.calls, []);
  key('bookmarks', 'ArrowRight');
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes']);
  key('graph', 'ArrowLeft');
  key('changes', 'ArrowRight');
  key('graph', 'ArrowRight', false);
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes']);
  await panel.pick('web');
  assert.deepEqual(order(), ['graph', 'explorer', 'branches', 'bookmarks', 'changes']);
});

test('tabs: drag and drop moves a tab and ignores unrelated drops', () => {
  const win = panel.document.defaultView!;
  const drag = (type: string, dataTransfer: DataTransfer) =>
    Object.assign(new win.Event(type, { cancelable: true }), { dataTransfer });
  const data = new win.DataTransfer();
  tab('changes').dispatchEvent(drag('dragstart', data));
  assert.equal(data.effectAllowed, 'move');
  const over = drag('dragover', data);
  tab('graph').dispatchEvent(over);
  assert.equal(over.defaultPrevented, true);
  tab('graph').dispatchEvent(drag('drop', data));
  assert.deepEqual(order(), ['changes', 'graph', 'explorer', 'branches', 'bookmarks']);
  assert.deepEqual(panel.storage.get('tabOrder'), order());
  const foreign = new win.DataTransfer();
  foreign.setData('text/plain', 'graph');
  const unrelated = drag('dragover', foreign);
  tab('bookmarks').dispatchEvent(unrelated);
  assert.equal(unrelated.defaultPrevented, false);
  tab('bookmarks').dispatchEvent(drag('drop', foreign));
  assert.deepEqual(order(), ['changes', 'graph', 'explorer', 'branches', 'bookmarks']);
});
