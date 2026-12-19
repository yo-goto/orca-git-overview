import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const API = '/Users/dev/work/api';

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', {
    'file.create': (input) =>
      (input as { file: string }).file.endsWith('taken.ts')
        ? { ok: false, error: 'taken.ts already exists' }
        : { ok: true },
    'file.open': () => ({ opened: true }),
    'file.trash': (input) =>
      (input as { file: string }).file === 'tsconfig.json' ? { ok: false, error: 'locked' } : { ok: true },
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
const menu = (): HTMLElement | null => panel.document.querySelector('.menu');
const input = (): HTMLInputElement => panel.document.querySelector('.menu-input')!;

const rightClick = async (el: Element): Promise<void> => {
  const MouseEvent = panel.document.defaultView!.MouseEvent;
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
  await settle();
};

const choose = async (label: string): Promise<void> => {
  const item = [...menu()!.querySelectorAll('.menu-item')].find((b) => b.textContent === label);
  await panel.click(item ?? null);
};

const enter = async (name: string): Promise<void> => {
  await panel.type(input(), name);
  input().dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Enter' }));
  await settle();
};

test('explorer: a new file from a file row goes next to it, then opens', async () => {
  await tab('Explorer');
  await rightClick(row('README.md'));
  assert.equal(menu()?.querySelector('.menu-head')?.textContent, 'api/');
  for (const name of ['src', 'auth']) {
    const d = folder(name) as HTMLDetailsElement;
    d.open = true;
    d.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  }
  await rightClick(row('session.ts'));
  assert.equal(menu()?.querySelector('.menu-head')?.textContent, 'src/auth/');
  await choose('New File…');
  assert.equal(panel.document.activeElement, input());
  await enter('lib/new.ts');
  assert.equal(menu(), null);
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'src/auth/lib/new.ts', kind: 'file' }]);
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: API, file: 'src/auth/lib/new.ts' }]);
  assert.ok(panel.requests('repo.tree').length > 0, 'the tree is reloaded');
});

test('explorer: a new folder from a folder goes inside it and opens nothing', async () => {
  await tab('Explorer');
  await rightClick(folder('docs').querySelector('summary')!);
  await choose('New Folder…');
  await enter('notes');
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'docs/notes', kind: 'dir' }]);
  assert.deepEqual(panel.requests('file.open'), []);
});

test('explorer: the empty part of the list creates at the repository root', async () => {
  await tab('Explorer');
  await rightClick(body().querySelector('.list')!);
  await choose('New File…');
  await enter('CHANGELOG.md');
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'CHANGELOG.md', kind: 'file' }]);
});

test('explorer: a bad name or a refusal is shown in the menu, which stays open', async () => {
  await tab('Explorer');
  await rightClick(row('README.md'));
  await choose('New File…');
  await enter('../out.ts');
  assert.match(menu()?.textContent ?? '', /without \.\./);
  assert.deepEqual(panel.requests('file.create'), []);
  await enter('taken.ts');
  assert.match(menu()?.textContent ?? '', /taken\.ts already exists/);
  assert.deepEqual(panel.requests('file.open'), []);
  input().dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle();
  assert.equal(menu(), null);
});

test('bookmarks: a bookmarked folder creates inside it, a bookmarked file next to it', async () => {
  await tab('Bookmarks');
  await rightClick(folder('src/auth'));
  assert.equal(menu()?.querySelector('.menu-head')?.textContent, 'src/auth/');
  await rightClick(row('README.md'));
  await choose('New Folder…');
  await enter('notes');
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'notes', kind: 'dir' }]);
});

const labels = (): string[] => [...menu()!.querySelectorAll('button')].map((b) => b.textContent ?? '');
const press = (label: string) =>
  panel.click([...menu()!.querySelectorAll('button')].find((b) => b.textContent === label) ?? null);

test('explorer: deleting a file asks first, and Cancel sends nothing', async () => {
  await tab('Explorer');
  await rightClick(row('README.md'));
  await choose('Delete');
  assert.match(menu()?.textContent ?? '', /Move README\.md to the Trash\?/);
  assert.equal(panel.document.activeElement?.textContent, 'Cancel');
  await press('Cancel');
  assert.equal(menu(), null);
  assert.deepEqual(panel.requests('file.trash'), []);
});

test('explorer: a confirmed delete moves the file or folder to the Trash and reloads', async () => {
  await tab('Explorer');
  await rightClick(row('README.md'));
  await choose('Delete');
  await press('Move to Trash');
  assert.equal(menu(), null);
  await rightClick(folder('docs'));
  await choose('Delete');
  assert.match(menu()?.textContent ?? '', /Move docs\/ to the Trash\?/);
  await press('Move to Trash');
  assert.deepEqual(panel.requests('file.trash'), [
    { path: API, file: 'README.md' },
    { path: API, file: 'docs' },
  ]);
  assert.ok(panel.requests('repo.tree').length > 0, 'the tree is reloaded');
});

test('explorer: a refused delete is shown in the menu', async () => {
  await tab('Explorer');
  await rightClick(row('tsconfig.json'));
  await choose('Delete');
  await press('Move to Trash');
  assert.match(menu()?.textContent ?? '', /locked/);
});

test('explorer: the repository root cannot be deleted', async () => {
  await tab('Explorer');
  await rightClick(body().querySelector('.list')!);
  assert.deepEqual(labels(), ['Reveal in Finder', 'New File…', 'New Folder…']);
});

test('bookmarks: a bookmarked folder can be deleted', async () => {
  await tab('Bookmarks');
  await rightClick(folder('src/auth'));
  await choose('Delete');
  await press('Move to Trash');
  assert.deepEqual(panel.requests('file.trash'), [{ path: API, file: 'src/auth' }]);
});

const addBtn = (el: Element): HTMLElement =>
  el.querySelector(':scope > summary button[aria-label="Add a file or folder"]')!;

test('explorer: the add button of a folder makes a file, or a folder when the name ends with /', async () => {
  await tab('Explorer');
  await panel.click(addBtn(folder('docs')));
  assert.equal(panel.document.activeElement, input());
  assert.equal((folder('docs') as HTMLDetailsElement).open, false, 'the button does not open the folder');
  await enter('guide.md');
  await panel.click(addBtn(folder('docs')));
  await enter('notes/');
  assert.deepEqual(panel.requests('file.create'), [
    { path: API, file: 'docs/guide.md', kind: 'file' },
    { path: API, file: 'docs/notes', kind: 'dir' },
  ]);
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: API, file: 'docs/guide.md' }]);
});

test('explorer: New File with a trailing slash makes a folder', async () => {
  await tab('Explorer');
  await rightClick(row('README.md'));
  await choose('New File…');
  await enter('assets/');
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'assets', kind: 'dir' }]);
  assert.deepEqual(panel.requests('file.open'), []);
});

test('bookmarks: a bookmarked folder has the add button too', async () => {
  await tab('Bookmarks');
  await panel.click(addBtn(folder('src/auth')));
  await enter('keys/');
  assert.deepEqual(panel.requests('file.create'), [{ path: API, file: 'src/auth/keys', kind: 'dir' }]);
});
