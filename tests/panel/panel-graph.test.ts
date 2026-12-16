import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { GRAPH } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

let refuse = false;
let more = false;
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph', {
    'repo.graph': () => ({ commits: GRAPH, head: 'c9', hasMore: more }),
    'repo.switch': () =>
      refuse ? { ok: false, message: 'local changes would be overwritten' } : { ok: true, message: 'Now on main' },
  });
});
beforeEach(async () => {
  refuse = false;
  more = false;
  await panel.pick('api');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const text = (): string => panel.document.body.textContent ?? '';
const label = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.grow .ref')].find((r) => r.textContent === name) ?? null;
const button = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.confirm button')].find((b) => b.textContent === name) ?? null;
const shownTab = (): string | undefined => panel.document.querySelector<HTMLElement>('.tab.on')?.dataset.tab;

test('graph: a branch label asks before switching, without opening the commit', async () => {
  await panel.click(label('main'));
  assert.match(text(), /Switch to main\?/);
  assert.deepEqual(panel.requests('commit.detail'), []);
  await panel.click(button('Cancel'));
  assert.doesNotMatch(text(), /Switch to main\?/);
  assert.deepEqual(panel.requests('repo.switch'), []);
});

test('graph: confirming switches to the branch of the label and stays in Graph', async () => {
  await panel.click(label('main'));
  await panel.click(button('Switch'));
  assert.deepEqual(panel.requests('repo.switch'), [{ path: API, branch: 'main', remote: false }]);
  assert.match(text(), /Now on main/);
  assert.equal(shownTab(), 'graph');
});

test('graph: a remote branch label switches to the remote branch', async () => {
  await panel.click(label('origin/main'));
  await panel.click(button('Switch'));
  assert.deepEqual(panel.requests('repo.switch'), [{ path: API, branch: 'origin/main', remote: true }]);
});

test('graph: a refused switch shows why and keeps asking', async () => {
  refuse = true;
  await panel.click(label('main'));
  await panel.click(button('Switch'));
  assert.match(text(), /local changes would be overwritten/);
  assert.match(text(), /Switch to main\?/);
});

test('graph: the current branch and tags are not buttons', () => {
  assert.equal(label('main')?.tagName, 'BUTTON');
  assert.equal(label('feat/auth-refresh')?.tagName, 'SPAN');
  assert.equal(label('v1.2.0')?.tagName, 'SPAN');
});

const showLongHistory = async (): Promise<void> => {
  more = true;
  await panel.pick('web');
  await panel.pick('api');
  panel.calls.length = 0;
};
const scrolled = (): HTMLElement => {
  const el = panel.document.querySelector<HTMLElement>('.gscroll');
  assert.ok(el !== null);
  return el;
};
const loadMore = (): Element | null =>
  [...panel.document.querySelectorAll('button')].find((b) => b.textContent === 'Load 300 more') ?? null;

test('graph: the load more button is the last thing in the scrolled graph', async () => {
  await showLongHistory();
  const button = loadMore();
  assert.equal(scrolled().lastElementChild?.contains(button) === true, true);
  assert.equal(scrolled().lastElementChild?.querySelector('.grow') === null, true);
});

test('graph: load more asks for a longer graph', async () => {
  await showLongHistory();
  await panel.click(loadMore());
  assert.deepEqual(panel.requests('repo.graph'), [{ path: API, limit: 600, remotes: true, branch: 'HEAD' }]);
});

test('graph: load more keeps the scroll position', async () => {
  await showLongHistory();
  scrolled().scrollTop = 40;
  await panel.click(loadMore());
  assert.equal(scrolled().scrollTop, 40);
});

test('graph: no load more button at the end of the history', () => {
  assert.equal(loadMore() === null, true);
});
