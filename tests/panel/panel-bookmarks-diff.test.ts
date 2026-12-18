import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

const ROOT = '/Users/dev/work';

const CHANGES: Readonly<Record<string, readonly ChangedFile[]>> = {
  [`${ROOT}/api`]: [
    { path: 'src/auth/session.ts', statusLetter: 'M', changeGroup: 'staged' },
    { path: 'src/auth/session.ts', statusLetter: 'M', changeGroup: 'unstaged' },
    { path: 'src/auth/refresh.ts', statusLetter: 'M', changeGroup: 'staged' },
  ],
  [`${ROOT}/infra`]: [
    { path: 'README.md', statusLetter: 'M', changeGroup: 'unstaged' },
    { path: 'src/gone.ts', statusLetter: 'D', changeGroup: 'unstaged' },
  ],
};
const SHOW = 'Show the diff in the panel';
const NATIVE = "Native diff: Orca's diff view in a tab";
const PATHS = ['README.md', 'src/auth/refresh.ts', 'src/auth/session.ts', 'src/auth/user.ts'];

type Input = { readonly path: string };

const filesOf = (input: unknown): readonly ChangedFile[] => CHANGES[(input as Input).path] ?? [];

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'all-bookmarks', {
    'repo.files': (input) => ({ files: filesOf(input), total: filesOf(input).length }),
    'repo.tree': () => ({ paths: PATHS, dirs: [], total: PATHS.length }),
    'file.diff.open': () => ({ opened: true }),
    'file.open': () => ({ opened: true }),
  });
});
beforeEach(async () => {
  if (allOn()) await toggleAll();
  await panel.pick('api');
  await tab('Bookmarks');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const allOn = (): boolean => panel.document.querySelector('.all-bookmarks') !== null;
const toggleAll = () =>
  panel.click(panel.document.querySelector('.header button[aria-label="Bookmarks of all repos"]'));
const tab = (label: string) => panel.click(panel.document.querySelector(`button.tab[aria-label="${label}"]`));
const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;
const row = (name: string, within: Element = body()): Element =>
  [...within.querySelectorAll('.row')].find((r) => r.querySelector('.fname')?.textContent === name)!;
const button = (el: Element, label: string): Element | null => el.querySelector(`button[aria-label="${label}"]`);
const diffButtons = (el: Element): boolean[] => [button(el, SHOW) !== null, button(el, NATIVE) !== null];
const request = (repo: string, file: string, changeGroup: string, engine = 'plugin') => ({
  path: `${ROOT}/${repo}`,
  file,
  changeGroup,
  engine,
});

test('bookmarks: the diff button opens the diff of a changed file', async () => {
  await panel.click(button(row('refresh.ts'), SHOW));
  await panel.click(button(row('refresh.ts'), NATIVE));
  assert.deepEqual(panel.requests('file.diff.open'), [
    request('api', 'src/auth/refresh.ts', 'staged'),
    request('api', 'src/auth/refresh.ts', 'staged', 'native'),
  ]);
  assert.deepEqual(panel.requests('file.open'), []);
});

test('bookmarks: a file with both staged and unstaged changes opens the unstaged diff', async () => {
  await panel.click(button(row('session.ts'), SHOW));
  assert.deepEqual(panel.requests('file.diff.open'), [request('api', 'src/auth/session.ts', 'unstaged')]);
});

test('bookmarks: an unchanged file has no diff button', () => {
  assert.deepEqual(diffButtons(row('user.ts')), [false, false]);
  assert.deepEqual(diffButtons(row('README.md')), [false, false]);
});

test('explorer: the diff button opens the diff of a changed file', async () => {
  await tab('Explorer');
  await panel.type(body().querySelector('#q-explorer'), 'session');
  await panel.click(button(row('session.ts'), SHOW));
  assert.deepEqual(panel.requests('file.diff.open'), [request('api', 'src/auth/session.ts', 'unstaged')]);
});

test('bookmarks: the row of a deleted file opens the diff of the deletion', async () => {
  await panel.pick('infra');
  await tab('Bookmarks');
  await panel.click(button(row('src/gone.ts'), SHOW));
  assert.deepEqual(panel.requests('file.diff.open'), [request('infra', 'src/gone.ts', 'unstaged')]);
});

test('bookmarks: in the list of all repos, the diff opens for the repo of the row', async () => {
  await toggleAll();
  const infra = [...panel.document.querySelectorAll('.all-bookmarks-body > .list > details')].find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === 'infra',
  )!;
  await panel.click(button(row('README.md', infra), SHOW));
  assert.deepEqual(panel.requests('file.diff.open'), [request('infra', 'README.md', 'unstaged')]);
});
