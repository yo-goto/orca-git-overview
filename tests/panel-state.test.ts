import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { Window } from 'happy-dom';
import { SCENARIOS } from '../tools/preview/fixtures';
import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';
const handlers = SCENARIOS.graph.handlers;
const scan = handlers['repos.list']!();
const graph = handlers['repo.graph']!({ path: API, limit: 300, remotes: true });

let commits = graph.commits;
let repos = scan.repos;

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'graph', {
    'repos.list': () => ({ ...scan, repos }),
    'repo.graph': () => ({ ...graph, commits, hasMore: true }),
  });
});
beforeEach(() => {
  commits = graph.commits;
  repos = scan.repos;
  panel.calls.length = 0;
});
after(() => panel.close());

const $ = (selector: string): HTMLElement | null => panel.document.querySelector(selector);
const refresh = () => panel.click($('button[aria-label="Refresh"]'));
const tab = (label: string) => panel.click($(`button.tab[aria-label="${label}"]`));
const row = (subject: string): Element | null =>
  [...panel.document.querySelectorAll('.grow')].find((r) => r.querySelector('.gsub')?.textContent === subject) ?? null;
const names = () => panel.calls.map((c) => c.name);

test('panel: rescan reloads the files and the graph at its current size', async () => {
  await panel.click([...panel.document.querySelectorAll('button')].find((b) => /more/i.test(b.textContent!)) ?? null);
  panel.calls.length = 0;
  await refresh();
  assert.deepEqual(names().sort(), ['repo.files', 'repo.graph', 'repos.list']);
  assert.equal((panel.requests('repo.graph')[0] as { limit: number }).limit, 600);
});

test('panel: picking a repo on the graph tab loads files, graph and branches', async () => {
  await panel.pick('web');
  assert.deepEqual(names().sort(), ['repo.branches', 'repo.files', 'repo.graph']);
  assert.equal((panel.requests('repo.graph')[0] as { limit: number }).limit, 300);
  await panel.pick('api');
});

test('panel: the explorer reads the tree, and the graph is not read twice', async () => {
  await tab('Explorer');
  assert.deepEqual(names(), ['repo.tree']);
  panel.calls.length = 0;
  await refresh();
  assert.deepEqual(names().sort(), ['repo.files', 'repo.tree', 'repos.list']);
  panel.calls.length = 0;
  await tab('Graph');
  assert.deepEqual(names(), []);
});

test('panel: a selected commit stays selected while the reload still has it', async () => {
  await panel.click(row('docs: describe the session lifetime'));
  await refresh();
  assert.ok(row('docs: describe the session lifetime')?.classList.contains('cur'));
  assert.ok($('.gdetail'));
});

test('panel: the commit detail closes when the commit disappears', async () => {
  await panel.click(row('docs: describe the session lifetime'));
  commits = graph.commits.filter((c) => c.hash !== 'c6');
  await refresh();
  assert.equal($('.gdetail'), null);
});

test('panel: a selected repo that disappears is deselected', async () => {
  repos = scan.repos.filter((r) => r.path !== API);
  await refresh();
  assert.equal($('.item.repo.cur'), null);
  assert.equal($('.tabs'), null);
  assert.deepEqual(names(), ['repos.list']);
});
