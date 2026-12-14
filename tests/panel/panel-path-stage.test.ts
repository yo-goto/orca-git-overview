import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

const change = (path: string, changeGroup: ChangedFile['changeGroup'], statusLetter = 'M'): ChangedFile => ({
  path,
  changeGroup,
  statusLetter,
});

const FILES: readonly ChangedFile[] = [
  change('src/auth/refresh.ts', 'staged'),
  change('src/auth/session.ts', 'staged'),
  change('src/auth/session.ts', 'unstaged'),
  change('src/auth/old.ts', 'unstaged', 'D'),
  change('src/auth/clash.ts', 'conflict', 'U'),
  change('src/routes/login.ts', 'unstaged'),
  change('src/gone.ts', 'unstaged', 'D'),
];

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', {
    'repo.files': () => ({ files: FILES, total: FILES.length }),
    'file.stage': () => ({ ok: true }),
  });
});
beforeEach(async () => {
  panel.document.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  await panel.pick('api');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;
const tab = (label: string) => panel.click(panel.document.querySelector(`button.tab[aria-label="${label}"]`));
const row = (name: string): Element =>
  [...body().querySelectorAll('.row')].find((i) => i.querySelector('.fname')?.textContent === name)!;
const folder = (name: string): Element =>
  [...body().querySelectorAll('details.dir')].find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === name,
  )!;
const folderBtn = (name: string, label: string): Element | null =>
  folder(name).querySelector(`:scope > summary button[aria-label="${label}"]`);
const rowBtn = (name: string, label: string): Element | null =>
  row(name).querySelector(`button[aria-label="${label}"]`);
const menuLabels = (): string[] => [...panel.document.querySelectorAll('.menu-item')].map((b) => b.textContent ?? '');
const rightClick = async (el: Element): Promise<void> => {
  const MouseEvent = panel.document.defaultView!.MouseEvent;
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
  await settle();
};
const open = (name: string): void => {
  const d = folder(name) as HTMLDetailsElement;
  d.open = true;
  d.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
};
const showInChanges = async (el: Element): Promise<void> => {
  await rightClick(el);
  await panel.click(
    [...panel.document.querySelectorAll('.menu-item')].find((b) => b.textContent === 'Show in Changes') ?? null,
  );
};
const search = (): HTMLInputElement => body().querySelector('#q-changes')!;
const names = (): string[] => [...body().querySelectorAll('.row .fname')].map((e) => e.textContent ?? '');

test('bookmarks: a folder stages what is not staged under it, deletions too, and no conflict', async () => {
  await tab('Bookmarks');
  await panel.click(folderBtn('src/auth', 'Stage folder'));
  assert.deepEqual(panel.requests('file.stage'), [
    { path: API, files: ['src/auth/session.ts', 'src/auth/old.ts'], op: 'stage' },
  ]);
});

test('bookmarks: a folder unstages what is staged under it', async () => {
  await tab('Bookmarks');
  await panel.click(folderBtn('src/auth', 'Unstage folder'));
  assert.deepEqual(panel.requests('file.stage'), [
    { path: API, files: ['src/auth/refresh.ts', 'src/auth/session.ts'], op: 'unstage' },
  ]);
});

test('bookmarks: a file row offers what its changes allow, a missing one can stage its deletion', async () => {
  await tab('Bookmarks');
  assert.equal(rowBtn('README.md', 'Stage (git add)'), null);
  assert.equal(rowBtn('README.md', 'Unstage (git reset)'), null);
  await panel.click(rowBtn('src/gone.ts', 'Stage (git add)'));
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, files: ['src/gone.ts'], op: 'stage' }]);
});

test('explorer: rows and folders have the same buttons', async () => {
  await tab('Explorer');
  assert.ok(folderBtn('src', 'Stage folder'));
  open('src');
  open('auth');
  assert.ok(rowBtn('session.ts', 'Stage (git add)'));
  await panel.click(rowBtn('session.ts', 'Unstage (git reset)'));
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, files: ['src/auth/session.ts'], op: 'unstage' }]);
});

test('explorer: with the path filter on, a folder stages only the matching changes', async () => {
  await tab('Explorer');
  await panel.type(body().querySelector('#q-explorer'), 'session');
  await panel.click(folderBtn('src/auth', 'Stage folder'));
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, files: ['src/auth/session.ts'], op: 'stage' }]);
  await panel.type(body().querySelector('#q-explorer'), '');
});

test('bookmarks: Show in Changes lists only the changes under the folder', async () => {
  await tab('Bookmarks');
  await showInChanges(folder('src/auth').querySelector('summary')!);
  assert.equal(search().value, 'src/auth/');
  assert.ok(names().includes('session.ts'));
  assert.ok(!names().includes('login.ts'));
  assert.equal(panel.storage.get('tab'), 'changes');
});

test('bookmarks: a deleted bookmark can be shown in Changes, an unchanged file has no such item', async () => {
  await tab('Bookmarks');
  await rightClick(row('README.md'));
  assert.ok(menuLabels().includes('New File…'));
  assert.ok(!menuLabels().includes('Show in Changes'));
  panel.document.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  await showInChanges(row('src/gone.ts'));
  assert.equal(search().value, 'src/gone.ts');
});

test('file rows mark what is staged, and whether more is not', async () => {
  await tab('Explorer');
  open('src');
  open('auth');
  const mark = (name: string): string | null | undefined =>
    row(name).querySelector('.staged-mark')?.getAttribute('title');
  assert.equal(mark('refresh.ts'), 'Staged');
  assert.equal(mark('session.ts'), 'Staged, with more changes not staged');
  open('routes');
  assert.equal(mark('login.ts'), undefined);
  await tab('Bookmarks');
  assert.equal(mark('refresh.ts'), 'Staged');
});
