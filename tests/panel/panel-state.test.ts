import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';
const handlers = SCENARIOS.graph.handlers;
const scan = handlers['repos.list']!();
const graph = handlers['repo.graph']!({ path: API, limit: 300, remotes: true });

let commits = graph.commits;
let repos = scan.repos;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph', {
    'repos.list': () => ({ ...scan, repos }),
    'repo.graph': () => ({ ...graph, commits, hasMore: true }),
    'file.diff.open': () => ({ opened: false, reason: 'no-workspace' }),
    'file.open': () => ({ opened: false, reason: 'no-workspace' }),
    'repo.switch': () => {
      throw new Error('worker timed out');
    },
  });
});
beforeEach(() => {
  commits = graph.commits;
  repos = scan.repos;
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const $ = (selector: string): HTMLElement | null => panel.document.querySelector(selector);
const refresh = () => panel.click($('button[aria-label="Refresh all repos"]'));
const tab = (label: string) => panel.click($(`button.tab[aria-label="${label}"]`));
const row = (subject: string): Element | null =>
  [...panel.document.querySelectorAll('.grow')].find((r) => r.querySelector('.gsub')?.textContent === subject) ?? null;
const names = () => panel.calls.map((c) => c.name);

test('panel: rescan reloads the files and the graph at its current size', async () => {
  await panel.click([...panel.document.querySelectorAll('button')].find((b) => /more/i.test(b.textContent)) ?? null);
  panel.calls.length = 0;
  await refresh();
  assert.deepEqual(names().sort(), ['repo.branches', 'repo.files', 'repo.graph', 'repos.list']);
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
  assert.deepEqual(names().sort(), ['repo.branches', 'repo.files', 'repo.tree', 'repos.list']);
  panel.calls.length = 0;
  await tab('Graph');
  assert.deepEqual(names(), []);
});

test('panel: a selected commit stays selected while the reload still has it', async () => {
  await panel.click(row('docs: describe the session lifetime'));
  await refresh();
  assert.equal(row('docs: describe the session lifetime')?.classList.contains('cur'), true);
  assert.ok($('.pane-commit'));
});

test('panel: the commit detail closes when the commit disappears', async () => {
  await panel.click(row('docs: describe the session lifetime'));
  commits = graph.commits.filter((c) => c.hash !== 'c6');
  await refresh();
  assert.equal($('.pane-commit'), null);
});

test('panel: a selected repo that disappears is deselected', async () => {
  repos = scan.repos.filter((r) => r.path !== API);
  await refresh();
  assert.equal($('.row.repo.cur'), null);
  assert.equal($('.tabs'), null);
  assert.deepEqual(names(), ['repos.list']);
});

const button = (label: string, root: ParentNode = panel.document): Element | null =>
  root.querySelector(`button[aria-label="${label}"]`);
const rowNamed = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.row')].find(
    (i) => (i.querySelector('.fname') ?? i.querySelector('.title'))?.textContent === name,
  ) ?? null;
const text = () => $('#app')!.textContent ?? '';
const HISTORY = 'File history: commits that touched this file (follows renames)';

test('panel: a diff or file that does not open says why', async () => {
  await refresh();
  await panel.pick('api');
  await tab('Changes');
  await panel.click(rowNamed('session.ts'));
  assert.match(text(), /No Orca workspace registered for \/Users\/dev\/work\/api/);
  await panel.click($('.notice.warn[data-tip], .notice.warn[title]'));
  assert.doesNotMatch(text(), /No Orca workspace registered/);
  await panel.click(button('Open file', rowNamed('session.ts')!));
  assert.match(text(), /No Orca workspace registered for \/Users\/dev\/work\/api/);
});

test('panel: the history button opens and closes the file history', async () => {
  await panel.click(button(HISTORY, rowNamed('session.ts')!));
  assert.match(text(), /History of src\/auth\/session\.ts/);
  assert.match(text(), /No commits for this file\./);
  await panel.click(button(HISTORY, rowNamed('session.ts')!));
  assert.doesNotMatch(text(), /History of/);
});

test('panel: a repo without changes says so', async () => {
  await panel.pick('docs');
  assert.match(text(), /No changes\./);
});

test('panel: picking a branch asks to switch, picking the current one cancels', async () => {
  await panel.pick('api');
  await tab('Branches');
  await panel.click(rowNamed('main'));
  assert.match(text(), /Switch to main\?/);
  assert.equal(rowNamed('main')?.classList.contains('cur'), true);
  await panel.click(rowNamed('feat/auth-refresh'));
  assert.doesNotMatch(text(), /Switch to main\?/);
  assert.notEqual(rowNamed('main')?.classList.contains('cur'), true);
});

test('panel: a switch request that fails leaves no "Switching..." behind', async () => {
  await panel.click(rowNamed('main'));
  await panel.click([...panel.document.querySelectorAll('.confirm button')][0]!);
  assert.match(text(), /Switch: worker timed out/);
  assert.doesNotMatch(text(), /Switching\.\.\./);
});
