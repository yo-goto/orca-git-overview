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
});
afterAll(() => panel.close());

const $ = (selector: string): HTMLElement | null => panel.document.querySelector(selector);
const el = (selector: string): HTMLElement => {
  const found = $(selector);
  assert.ok(found, selector);
  return found;
};
const headers = (): string[] => [...panel.document.querySelectorAll('.pane-title')].map((e) => e.textContent ?? '');
const toggle = (pane: string): HTMLElement => el(`.pane-${pane} .pane-toggle`);
const closed = (): string[] => (panel.storage.get('view') as { closed: string[] }).closed;
const saved = (): Promise<unknown> => new Promise((r) => setTimeout(r, 300));
const commit = (): Element => el('.grow:not(.unc)');

test('panes: the repositories and the selected repo, then the commit once one is picked', async () => {
  assert.deepEqual(headers(), ['Repositories', 'Details: api']);
  await panel.click(commit());
  assert.deepEqual(headers(), ['Repositories', 'Details: api', 'Commit: c9']);
  assert.equal(el('.pane-commit .pane-hash').getAttribute('title'), 'c9');
});

test('panes: a header collapses its pane and remembers it, and opens it again', async () => {
  await panel.click(toggle('repos'));
  assert.equal(toggle('repos').getAttribute('aria-expanded'), 'false');
  assert.equal($('.row.repo'), null);
  await saved();
  assert.ok(closed().includes('pane:repos'));
  await panel.click(toggle('repos'));
  assert.ok($('.row.repo'));
  await saved();
  assert.ok(!closed().includes('pane:repos'));
});

test('panes: picking a commit or a repo opens its pane again', async () => {
  await panel.click(toggle('commit'));
  assert.equal($('.pane-commit > .pane-body'), null);
  assert.equal(el('.pane-commit .pane-title').textContent, 'Commit: c9');
  await panel.click(commit());
  assert.ok($('.pane-commit > .pane-body'));
  await panel.click(toggle('repo'));
  assert.equal($('.tabs'), null);
  assert.equal(el('.pane-repo .pane-title').textContent, 'Details: api');
  assert.equal(el('.pane-repo .pane-path').getAttribute('title'), '/Users/dev/work/api');
  await panel.pick('api');
  assert.ok($('.tabs'));
});

test('panes: each keeps its scroll position when the panel renders again', async () => {
  el('.pane-repos > .pane-body').scrollTop = 40;
  el('.gscroll').scrollTop = 30;
  await panel.click(commit());
  assert.equal(el('.pane-repos > .pane-body').scrollTop, 40);
  assert.equal(el('.gscroll').scrollTop, 30);
});

test('panes: the scroll positions are saved', async () => {
  el('.pane-repos > .pane-body').scrollTop = 25;
  el('.pane-repos > .pane-body').dispatchEvent(new win.Event('scroll'));
  await saved();
  assert.equal((panel.storage.get('view') as { reposScroll: number }).reposScroll, 25);
});

test('panes: the splitter under the repositories changes their largest height', () => {
  el('.pane-repos + .vsplit').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(panel.storage.get('reposR'), 0.45);
  assert.equal(el('.pane-repos').style.maxHeight, '45%');
});

test('theme: the class Orca puts on the root wins over the background', async () => {
  const root = panel.document.documentElement;
  root.classList.add('light');
  await panel.click(toggle('repos'));
  assert.equal(root.dataset.theme, 'light');
  root.classList.replace('light', 'dark');
  await panel.click(toggle('repos'));
  assert.equal(root.dataset.theme, 'dark');
});

test('panes: the search, filter, list and tree buttons are offered only while the list shows', async () => {
  const buttons = (): number => el('.pane-repos > .pane-head').querySelectorAll('.ico-btn').length;
  assert.equal(buttons(), 4);
  await panel.click(toggle('repos'));
  assert.equal(buttons(), 0);
  await panel.click(toggle('repos'));
  assert.equal(buttons(), 4);
});
