import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';
const EXTRA = { 'file.stage': () => ({ ok: true }) };

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'changes', EXTRA);
});
beforeEach(async () => {
  await panel.pick('api');
  await tab('Changes');
  if (filterToggle()?.getAttribute('aria-pressed') === 'true') await panel.click(filterToggle());
  await panel.type(body().querySelector('#q-changes'), '');
  const unmark = (): Element | null => body().querySelector('button[aria-label="Remove the bookmark"]');
  while (unmark() !== null) await panel.click(unmark());
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;
const tab = (label: string) => panel.click(panel.document.querySelector(`button.tab[aria-label="${label}"]`));
const filterToggle = (): Element | null => body().querySelector('button[aria-label="Only bookmarked"]');
const names = (): string[] => [...body().querySelectorAll('.row .fname')].map((e) => e.textContent ?? '').sort();
const row = (name: string): Element | undefined =>
  [...body().querySelectorAll('.row')].find((r) => r.querySelector('.fname')?.textContent === name);
const folder = (name: string): Element | undefined =>
  [...body().querySelectorAll('details.dir')].find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === name,
  );
const section = (name: string): Element | undefined =>
  [...body().querySelectorAll('details:not(.dir)')].find(
    (d) => d.querySelector(':scope > summary > .stitle')?.textContent === name,
  );
const fileStar = (name: string): Element | null => row(name)?.querySelector('button[aria-label*="ookmark"]') ?? null;
const markFile = (name: string): Promise<void> => panel.fromMenu(row(name) ?? null, 'Bookmark');
const folderStar = (name: string): Element | null =>
  folder(name)?.querySelector(':scope > summary button[aria-label*="ookmark"]') ?? null;
const marked = (star: Element | null): boolean => star?.classList.contains('bm-on') === true;
const stored = (): readonly string[] =>
  (panel.storage.get('bookmarks') as Record<string, string[]> | undefined)?.[API] ?? [];
const hiddenNotice = (): string | undefined =>
  body().querySelector('.commit-box .hidden-staged')?.textContent ?? undefined;

test('changes: the menu adds a bookmark, and the star removes it', async () => {
  await markFile('session.ts');
  await panel.click(folderStar('routes'));
  assert.deepEqual(stored(), ['src/auth/session.ts', 'src/routes/']);
  assert.equal(marked(fileStar('session.ts')), true);
  assert.equal(marked(folderStar('routes')), true);
  // A file under a bookmarked folder has no mark of its own.
  assert.equal(fileStar('login.ts'), null);
  await tab('Bookmarks');
  assert.ok(row('session.ts') !== undefined);
  assert.ok(folder('src/routes') !== undefined);
  await tab('Changes');
  await panel.click(fileStar('session.ts'));
  assert.deepEqual(stored(), ['src/routes/']);
  assert.equal(fileStar('session.ts'), null);
});

test('changes: the filter lists the bookmarked changes, on top of the path search', async () => {
  await markFile('session.ts');
  await panel.click(folderStar('routes'));
  await panel.click(filterToggle());
  assert.deepEqual(names(), ['login.ts', 'session.ts']);
  assert.equal(panel.storage.get('changesBookmarked'), true);
  await panel.type(body().querySelector('#q-changes'), 'login');
  assert.deepEqual(names(), ['login.ts']);
});

test('changes: says so when no change is bookmarked', async () => {
  await panel.click(filterToggle());
  assert.deepEqual(names(), []);
  assert.match(body().textContent ?? '', /No bookmarked changes\./);
});

test('changes: staging a filtered section leaves hidden files alone', async () => {
  await markFile('session.ts');
  await panel.click(filterToggle());
  await panel.click(section('Changes')?.querySelector(':scope > summary button[aria-label="Stage all"]') ?? null);
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, files: ['src/auth/session.ts'], op: 'stage' }]);
});

test('changes: warns when the filter hides staged changes', async () => {
  assert.equal(hiddenNotice(), undefined);
  await markFile('refresh.ts');
  await panel.click(filterToggle());
  assert.equal(hiddenNotice(), '1 staged file is hidden by the filter. Commit includes it.');
  await panel.click(filterToggle());
  assert.equal(hiddenNotice(), undefined);
  await markFile('token.test.ts');
  await panel.click(filterToggle());
  assert.equal(hiddenNotice(), undefined);
  await panel.type(body().querySelector('#q-changes'), 'session');
  assert.equal(hiddenNotice(), '2 staged files are hidden by the filter. Commit includes them.');
});
