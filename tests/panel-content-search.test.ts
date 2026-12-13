import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import { mountPanel, type MountedPanel } from './panel-harness';

const hit = (line: number, text: string) => ({ line, text, cutStart: false, cutEnd: false });
const FOUND = {
  files: [
    { path: 'README.md', hits: [hit(3, 'Sign in with a Token')] },
    { path: 'src/auth/refresh.ts', hits: [hit(4, 'const token = renew(token);'), hit(9, 'return token;')] },
    { path: 'src/routes/login.ts', hits: [hit(8, 'signIn(token)')] },
  ],
  truncated: false,
};

// What the next content search answers: a result, or a failure.
let answer: () => unknown = () => FOUND;

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', { 'repo.grep': () => answer() });
});
afterAll(() => panel.close());

const doc = (): Document => panel.document;
const tab = (label: string): Element | null => doc().querySelector(`button.tab[aria-label="${label}"]`);
const search = (): HTMLInputElement | null => doc().querySelector('input.search');
const toggle = (): HTMLElement | null => doc().querySelector('button[aria-label="Search the contents of the files"]');
const body = (): Element | null | undefined => doc().querySelector('.tabs')?.nextElementSibling;
const names = (): string[] => [...(body()?.querySelectorAll('.item .fname') ?? [])].map((e) => e.textContent ?? '');
const hitTexts = (): string[] => [...(body()?.querySelectorAll('.hit') ?? [])].map((e) => e.textContent ?? '');
const marks = (): string[] => [...(body()?.querySelectorAll('.hit mark') ?? [])].map((e) => e.textContent ?? '');
const greps = (): unknown[] => panel.requests('repo.grep');

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

const press = async (key: string, init: KeyboardEventInit = {}): Promise<void> => {
  const Keyboard = doc().defaultView!.KeyboardEvent;
  search()?.dispatchEvent(new Keyboard('keydown', { key, bubbles: true, ...init }));
  await settle();
};

/** The tab opened in content mode with an empty box and no request made yet. */
const open = async (label: string): Promise<void> => {
  answer = () => FOUND;
  await panel.pick('api');
  await panel.click(tab(label));
  if ((search()?.value ?? '') !== '') await panel.type(search(), '');
  if (toggle()?.classList.contains('primary') !== true) await panel.click(toggle());
  panel.calls.length = 0;
};

test('explorer: the toggle switches the box to the content search, and back', async () => {
  await open('Explorer');
  assert.equal(search()?.getAttribute('aria-label'), 'Search file contents (Enter)');
  await panel.click(toggle());
  assert.equal(search()?.getAttribute('aria-label'), 'Filter by path');
  await panel.type(search(), 'auth');
  assert.deepEqual(names(), ['auth.md', 'refresh.ts', 'session.ts', 'token.test.ts'], 'the path search again');
});

test('explorer: typing does not search, Enter does, once, with the query', async () => {
  await open('Explorer');
  await panel.type(search(), ' token ');
  assert.deepEqual(greps(), []);
  assert.match(body()?.textContent ?? '', /Press Enter to search the contents/);
  await press('Enter');
  assert.deepEqual(greps(), [{ path: '/Users/dev/work/api', query: 'token' }]);
});

test('explorer: before Enter the whole tree stays, under a hint', async () => {
  await open('Explorer');
  await panel.type(search(), 'auth');
  assert.deepEqual(names(), ['package.json', 'README.md', 'tsconfig.json'], 'not filtered by path either');
  assert.match(body()?.textContent ?? '', /Press Enter to search the contents/);
});

test('bookmarks: before Enter every bookmark stays, under a hint', async () => {
  await open('Bookmarks');
  await panel.type(search(), 'readme');
  assert.deepEqual(names(), ['README.md', 'refresh.ts', 'session.ts', 'token.test.ts', 'src/gone.ts']);
  assert.match(body()?.textContent ?? '', /Press Enter to search the contents/);
});

test('explorer: typing and committing a conversion preserve the expanded folders', async () => {
  await open('Explorer');
  const PanelEvent = doc().defaultView!.Event;
  const folder = (name: string): HTMLDetailsElement | undefined =>
    [...doc().querySelectorAll<HTMLDetailsElement>('details.dir')].find(
      (d) => d.querySelector('summary .stitle')?.textContent === name,
    );
  const src = folder('src');
  assert.ok(src);
  src.open = true;
  src.dispatchEvent(new PanelEvent('toggle'));
  await settle();
  const auth = folder('auth');
  assert.ok(auth);
  auth.open = true;
  auth.dispatchEvent(new PanelEvent('toggle'));
  await settle();
  const before = names();
  await panel.type(search(), 'にほんご');
  assert.equal(folder('src')?.open, true);
  assert.equal(folder('auth')?.open, true);
  assert.deepEqual(names(), before);
  const input = search();
  assert.ok(input);
  input.value = '日本語';
  input.dispatchEvent(new PanelEvent('compositionend', { bubbles: true }));
  await settle();
  assert.equal(folder('src')?.open, true);
  assert.equal(folder('auth')?.open, true);
  assert.equal(folder('docs')?.open, false);
  assert.deepEqual(names(), before);
  assert.deepEqual(greps(), []);
  await press('Escape');
  assert.equal(folder('src')?.open, true);
  assert.equal(folder('auth')?.open, true);
  assert.deepEqual(names(), before);
  for (const name of ['auth', 'src']) {
    const d = folder(name);
    assert.ok(d);
    d.open = false;
    d.dispatchEvent(new PanelEvent('toggle'));
    await settle();
  }
});

test('explorer: shows the files found in their folders, each with its lines and the words highlighted', async () => {
  await open('Explorer');
  await panel.type(search(), 'token');
  await press('Enter');
  // Folders first, as in the Explorer tree
  assert.deepEqual(names(), ['refresh.ts', 'login.ts', 'README.md']);
  assert.deepEqual(hitTexts(), [
    '4const token = renew(token);',
    '9return token;',
    '8signIn(token)',
    '3Sign in with a Token',
  ]);
  assert.deepEqual(marks(), ['token', 'token', 'token', 'token', 'Token']);
  assert.doesNotMatch(body()?.textContent ?? '', /Press Enter/);
});

test('explorer: a line found opens its file', async () => {
  await open('Explorer');
  await panel.type(search(), 'token');
  await press('Enter');
  const line = [...(body()?.querySelectorAll('.hit') ?? [])].find((e) => e.textContent?.startsWith('9'));
  await panel.click(line ?? null);
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: '/Users/dev/work/api', file: 'src/auth/refresh.ts' }]);
});

test('explorer: changing the query keeps the result and asks for Enter again', async () => {
  await open('Explorer');
  await panel.type(search(), 'token');
  await press('Enter');
  await panel.type(search(), 'tokens');
  assert.deepEqual(names(), ['refresh.ts', 'login.ts', 'README.md']);
  assert.match(body()?.textContent ?? '', /Press Enter to search the contents/);
  assert.equal(greps().length, 1);
});

test('explorer: Enter with fewer than two characters, or ending a conversion, does not search', async () => {
  await open('Explorer');
  await panel.type(search(), 't');
  await press('Enter');
  assert.match(body()?.textContent ?? '', /Type at least 2 characters/);
  await panel.type(search(), 'トークン');
  await press('Enter', { isComposing: true });
  assert.deepEqual(greps(), []);
});

test('explorer: says when no file holds the words, when lines are missing, and when the search fails', async () => {
  await open('Explorer');
  answer = () => ({ files: [], truncated: false });
  await panel.type(search(), 'nothing');
  await press('Enter');
  assert.match(body()?.textContent ?? '', /No file contains "nothing"/);
  answer = () => ({ ...FOUND, truncated: true });
  await press('Enter');
  assert.match(body()?.textContent ?? '', /Showing the first results only/);
  answer = () => {
    throw new Error('git grep timed out');
  };
  await panel.type(search(), 'other');
  await press('Enter');
  assert.match(body()?.textContent ?? '', /Content search failed: .*git grep timed out/);
});

test('explorer: Escape clears the query and shows the whole tree again', async () => {
  await open('Explorer');
  await panel.type(search(), 'token');
  await press('Enter');
  await press('Escape');
  assert.equal(search()?.value, '');
  assert.deepEqual(names(), ['package.json', 'README.md', 'tsconfig.json']);
  assert.deepEqual(hitTexts(), []);
});

test('bookmarks: searches only under the bookmarks and shows only the bookmarked files found', async () => {
  await open('Bookmarks');
  await panel.type(search(), 'token');
  await press('Enter');
  assert.deepEqual(greps(), [
    { path: '/Users/dev/work/api', query: 'token', paths: ['src/auth/', 'README.md', 'src/gone.ts'] },
  ]);
  assert.deepEqual(names().sort(), ['README.md', 'refresh.ts']);
  assert.deepEqual(hitTexts(), ['3Sign in with a Token', '4const token = renew(token);', '9return token;']);
});

test('bookmarks: the content mode is kept apart from the Explorer one', async () => {
  await open('Bookmarks');
  await panel.click(tab('Explorer'));
  await panel.click(toggle());
  assert.equal(search()?.getAttribute('aria-label'), 'Filter by path');
  await panel.click(tab('Bookmarks'));
  assert.equal(search()?.getAttribute('aria-label'), 'Search file contents (Enter)');
});
