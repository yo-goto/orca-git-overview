import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks');
});
afterAll(() => panel.close());

const tab = (label: string): Element | null => panel.document.querySelector(`button.tab[aria-label="${label}"]`);
const search = (): HTMLInputElement | null => panel.document.querySelector('input[aria-label="Filter by path"]');
const sortMenu = (): HTMLSelectElement | null => panel.document.querySelector('select[aria-label="Sort by"]');
const body = (): Element | null | undefined => panel.document.querySelector('.pane-repo > .pane-body');
const folders = (): string[] =>
  [...(body()?.querySelectorAll('details.dir > summary .stitle') ?? [])].map((e) => e.textContent ?? '');
const names = (): string[] => [...(body()?.querySelectorAll('.item .fname') ?? [])].map((e) => e.textContent ?? '');

const open = async (label: string): Promise<void> => {
  await panel.pick('api');
  await panel.click(tab(label));
  if ((search()?.value ?? '') !== '') await panel.type(search(), '');
};

test('every file list has a visible Sort label associated with its sort menu', async () => {
  for (const name of ['Explorer', 'Bookmarks', 'Changes']) {
    await open(name);
    const select = sortMenu();
    assert.ok(select);
    const label = [...(select.labels ?? [])].find((el) => el.textContent === 'Sort');
    assert.ok(label, `${name} has a Sort label`);
    assert.equal(label.control, select);
  }
});

test('explorer: typing a query shows only matching files, with their folders opened', async () => {
  await open('Explorer');
  search()?.focus();
  await panel.type(search(), 'auth');
  assert.deepEqual(names(), ['auth.md', 'refresh.ts', 'session.ts', 'token.test.ts']);
  assert.ok(panel.document.activeElement === search(), 'the search box keeps the focus');
});

test('explorer: a query that matches nothing says so', async () => {
  await open('Explorer');
  await panel.type(search(), 'nothing-like-this');
  assert.deepEqual(names(), []);
  assert.match(body()?.textContent ?? '', /No files match "nothing-like-this"/);
});

test('explorer: Escape clears the query', async () => {
  await open('Explorer');
  await panel.type(search(), 'auth');
  search()?.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(search()?.value, '');
  assert.deepEqual(names(), ['package.json', 'README.md', 'tsconfig.json']);
});

test('explorer: sorting by type reorders the files and is remembered', async () => {
  await open('Explorer');
  await panel.choose(sortMenu(), 'ext');
  assert.deepEqual(names(), ['package.json', 'tsconfig.json', 'README.md']);
  assert.deepEqual(panel.storage.get('sort'), { changes: 'path', explorer: 'ext', bookmarks: 'path' });
  await panel.choose(sortMenu(), 'path');
});

test('changes: the query filters every section, and sorting by status puts deleted files first', async () => {
  await open('Changes');
  await panel.click(panel.document.querySelector('button[aria-label="Flat list"]'));
  await panel.type(search(), 'auth');
  assert.deepEqual(names(), ['refresh.ts', 'token.test.ts', 'auth.md', 'session.ts']);
  await panel.type(search(), '');
  await panel.choose(sortMenu(), 'status');
  assert.deepEqual(names(), ['token.test.ts', 'refresh.ts', 'cookie.ts', 'auth.md', 'session.ts', 'login.ts']);
  await panel.choose(sortMenu(), 'path');
  await panel.click(panel.document.querySelector('button[aria-label="Tree by folder"]'));
});

test('changes: the query is kept per tab', async () => {
  await open('Changes');
  await panel.type(search(), 'login');
  await panel.click(tab('Explorer'));
  assert.equal(search()?.value, '');
  await panel.click(tab('Changes'));
  assert.equal(search()?.value, 'login');
  await panel.type(search(), '');
});

test('bookmarks: the query hides bookmarks with no matching file', async () => {
  await open('Bookmarks');
  await panel.type(search(), 'session');
  assert.deepEqual(names(), ['session.ts']);
  await panel.type(search(), 'readme');
  assert.deepEqual(names(), ['README.md']);
});

test('explorer: shows empty folders, and keeps them when the query matches them', async () => {
  await open('Explorer');
  assert.deepEqual(folders(), ['assets', 'docs', 'src']);
  await panel.type(search(), 'old');
  assert.deepEqual(folders(), ['src/legacy/old']);
  await panel.type(search(), 'auth');
  assert.ok(!folders().includes('assets'));
});
