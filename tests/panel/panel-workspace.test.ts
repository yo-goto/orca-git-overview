import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test, vi } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';

import { mountPanel, type MountedPanel } from './panel-harness';

const handlers = SCENARIOS.graph.handlers;
const scan = handlers['repos.list']!();
const WEB = '/Users/dev/work/web';

let workspaceId = 'a';
let repos = scan.repos;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'graph', {
    'repos.list': () => ({ ...scan, workspaceId, repos }),
    'repo.pr': () => ({ ok: false, reason: 'no-pull-request', error: '' }),
  });
});
afterAll(() => panel.close());

const $ = (selector: string): HTMLElement | null => panel.document.querySelector(selector);
const tab = (label: string) => panel.click($(`button.tab[aria-label="${label}"]`));
const shownRepo = (): string | undefined => $('.pane-repo .pane-path bdi')?.textContent ?? undefined;
const shownTab = (): string | undefined => $('button.tab.on')?.getAttribute('aria-label') ?? undefined;
const detailsOpen = (): boolean => $('.pane-repo .tabs') !== null;
const toggleDetails = () => panel.click($('.pane-repo .pane-head .pane-toggle'));
const search = (): HTMLInputElement | null =>
  $('.pane-repo input[type="search"], .pane-repo input[type="text"]') as HTMLInputElement | null;
const commitOpen = (): boolean => $('.pane-commit') !== null;
const row = (subject: string): Element | null =>
  [...panel.document.querySelectorAll('.grow')].find((r) => r.querySelector('.gsub')?.textContent === subject) ?? null;

// The panel reads again 300 ms after the event
const switchTo = async (id: string): Promise<void> => {
  workspaceId = id;
  panel.calls.length = 0;
  panel.emit('workspace.changed');
  await vi.waitFor(() => assert.ok(panel.requests('repos.list').length > 0));
  await new Promise((r) => setTimeout(r, 400));
};

test('panel: switching back to a workspace restores its repo, tab and sections', async () => {
  await panel.pick('api');
  await tab('Graph');
  await panel.click(row('docs: describe the session lifetime'));
  assert.equal(commitOpen(), true);

  await switchTo('b');
  await panel.pick('web');
  await tab('Explorer');
  await panel.type(search(), 'session');
  await toggleDetails();
  assert.equal(detailsOpen(), false);

  await switchTo('a');
  assert.equal(shownRepo(), 'api');
  assert.equal(shownTab(), 'Graph');
  assert.equal(detailsOpen(), true);
  assert.equal(commitOpen(), true);
  assert.equal(panel.requests('repo.graph').length, 1);

  await switchTo('b');
  assert.equal(shownRepo(), 'web');
  assert.equal(detailsOpen(), false);
  await toggleDetails();
  assert.equal(shownTab(), 'Explorer');
  assert.equal(search()?.value, 'session');
});

test('panel: the state of each workspace is stored for the next panel', async () => {
  await vi.waitFor(() => {
    const stored = panel.storage.get('workspaces') as { id: string; selected?: string; tab: string }[];
    assert.deepEqual(
      stored.map((w) => [w.id, w.selected, w.tab]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        ['a', '/Users/dev/work/api', 'graph'],
        ['b', WEB, 'explorer'],
      ],
    );
  });
});

test('panel: a saved repo that is gone leaves nothing selected', async () => {
  await switchTo('a');
  repos = scan.repos.filter((r) => r.path !== WEB);
  await switchTo('b');
  assert.equal($('.pane-repo'), null);
  assert.ok($('.pick-hint'));
  repos = scan.repos;
});

test('panel: switching back to a workspace restores the scroll of both panes', async () => {
  const body = (pane: string): HTMLElement => $(`.pane-${pane} > .pane-body`)!;
  const scrollTo = async (repos: number, repo: number): Promise<void> => {
    body('repos').scrollTop = repos;
    body('repo').scrollTop = repo;
    body('repo').dispatchEvent(new panel.document.defaultView!.Event('scroll'));
    await new Promise((r) => setTimeout(r, 300));
  };
  await switchTo('a');
  await panel.pick('api');
  await scrollTo(11, 22);
  await switchTo('b');
  await panel.pick('api');
  await scrollTo(33, 44);
  await switchTo('a');
  assert.deepEqual([body('repos').scrollTop, body('repo').scrollTop], [11, 22]);
});

test('panel: switching back to a workspace reads what its tab shows again', async () => {
  await switchTo('a');
  await panel.pick('api');
  await tab('Pull request');
  await switchTo('b');
  await tab('Explorer');
  await panel.click($('.pane-repo button[aria-label="Search the contents of the files"]'));
  await panel.type(search(), 'session');
  search()!.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Enter' }));
  await vi.waitFor(() => assert.ok(panel.requests('repo.grep').length > 0));

  await switchTo('a');
  assert.equal(shownTab(), 'Pull request');
  assert.equal(panel.requests('repo.pr').length, 1);
  await switchTo('b');
  assert.equal(panel.requests('repo.grep').length, 1);
});
