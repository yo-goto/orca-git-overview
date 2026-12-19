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
  change('src/auth/clash.ts', 'conflict', 'U'),
  change('src/auth/refresh.ts', 'staged'),
  change('src/auth/session.ts', 'unstaged'),
  change('src/auth/old.ts', 'unstaged', 'D'),
  change('src/auth/new.ts', 'untracked', '?'),
  change('src/gone.ts', 'unstaged', 'D'),
];

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'bookmarks', {
    'repo.files': () => ({ files: FILES, total: FILES.length }),
    'file.stage': () => ({ ok: true }),
    'file.discard': () => ({ ok: true }),
    'file.diff.open': () => ({ opened: true }),
    'file.open': () => ({ opened: true }),
    'file.log': () => ({ commits: [], truncated: false }),
    'file.revealInFinder': (input) =>
      (input as { file: string }).file === 'README.md' ? { ok: false, error: 'no Finder' } : { ok: true },
  });
});
beforeEach(async () => {
  panel.document.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  await panel.pick('api');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const body = (): Element => panel.document.querySelector('.pane-repo > .pane-body')!;
const tab = (label: string) => panel.click(panel.document.querySelector(`button.tab[aria-label="${label}"]`));
const row = (name: string): Element =>
  [...body().querySelectorAll('.row')].find((r) => r.querySelector('.fname')?.textContent === name)!;
const folder = (name: string): Element =>
  [...body().querySelectorAll('details.dir')].find(
    (d) => d.querySelector(':scope > summary .stitle')?.textContent === name,
  )!;
const buttons = (el: Element): string[] =>
  [...el.querySelectorAll(':scope > .title > button, :scope > summary button')].map(
    (b) => b.getAttribute('aria-label') ?? '',
  );

/** The labels of the open menu, with `-` between blocks. */
const menu = (): string[] =>
  [...panel.document.querySelectorAll('.menu > .menu-item, .menu > .menu-sep')].map((e) =>
    e.classList.contains('menu-sep') ? '-' : (e.textContent ?? ''),
  );
const rightClick = async (el: Element): Promise<void> => {
  const MouseEvent = panel.document.defaultView!.MouseEvent;
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
  await new Promise((r) => setTimeout(r, 0));
};
const openExplorer = async (): Promise<void> => {
  await tab('Explorer');
  for (const name of ['src', 'auth']) {
    const d = folder(name) as HTMLDetailsElement;
    d.open = true;
    d.dispatchEvent(new panel.document.defaultView!.Event('toggle'));
  }
};

const SHOW = 'Show the diff in the panel';

test('panel: a file row shows only the primary actions', async () => {
  await openExplorer();
  assert.deepEqual(buttons(row('session.ts')), [SHOW, 'Bookmark: show it in the Bookmarks tab', 'Stage (git add)']);
  await tab('Changes');
  assert.deepEqual(buttons(row('session.ts')), ['Open file', 'Discard changes', 'Stage (git add)']);
  assert.deepEqual(buttons(row('refresh.ts')), ['Open file', 'Unstage (git reset)']);
  await tab('Bookmarks');
  assert.deepEqual(buttons(row('src/gone.ts')), [SHOW, 'Remove the bookmark', 'Stage (git add)']);
});

test('panel: a bookmarked Changes row keeps its star', async () => {
  await tab('Changes');
  await panel.fromMenu(row('session.ts'), 'Bookmark');
  assert.deepEqual(buttons(row('session.ts')), [
    'Remove the bookmark',
    'Open file',
    'Discard changes',
    'Stage (git add)',
  ]);
  await panel.fromMenu(row('session.ts'), 'Remove Bookmark');
  assert.equal(buttons(row('session.ts')).includes('Remove the bookmark'), false);
});

test('panel: the actions taken off a row run from its context menu', async () => {
  await tab('Changes');
  await panel.fromMenu(row('session.ts'), 'Open Native Diff');
  assert.deepEqual(panel.requests('file.diff.open'), [
    { path: API, file: 'src/auth/session.ts', changeGroup: 'unstaged', engine: 'native' },
  ]);
  await panel.fromMenu(row('session.ts'), 'File History');
  assert.deepEqual(panel.requests('file.log'), [{ path: API, file: 'src/auth/session.ts' }]);
});

test('panel: the context menu lists only the actions that apply to the row', async () => {
  await tab('Changes');
  await rightClick(row('refresh.ts'));
  assert.equal(menu().includes('Discard Changes'), false);
  assert.equal(menu().includes('Stage'), false);
  await rightClick(row('old.ts'));
  assert.equal(menu().includes('Open File'), false);
  await rightClick(row('new.ts'));
  assert.equal(menu().includes('File History'), false);
  await rightClick(row('clash.ts'));
  assert.equal(menu().includes('Stage'), false);
  assert.equal(menu().includes('Discard Changes'), false);
  await openExplorer();
  await rightClick(row('README.md'));
  assert.deepEqual(menu(), [
    'Reveal in Explorer',
    'Reveal in Finder',
    '-',
    'Send to Agent',
    'Remove Bookmark',
    '-',
    'New File…',
    'New Folder…',
    '-',
    'Delete',
  ]);
});

test('panel: the context menu separates the actions in order', async () => {
  await tab('Changes');
  await rightClick(row('session.ts'));
  assert.deepEqual(menu(), [
    'Open File',
    'Open Diff',
    'Open Native Diff',
    'File History',
    'Reveal in Finder',
    '-',
    'Stage',
    '-',
    'Bookmark',
    '-',
    'Discard Changes',
  ]);
  await openExplorer();
  await rightClick(row('session.ts'));
  assert.deepEqual(menu(), [
    'Open Diff',
    'Open Native Diff',
    'Reveal in Explorer',
    'Reveal in Finder',
    '-',
    'Stage',
    'Show in Changes',
    '-',
    'Send to Agent',
    'Bookmark',
    '-',
    'New File…',
    'New Folder…',
    '-',
    'Delete',
  ]);
});

test('panel: a Changes row opens a context menu', async () => {
  await tab('Changes');
  await rightClick(row('session.ts'));
  assert.equal(panel.document.querySelector('.menu-head')?.textContent, 'src/auth/session.ts');
});

test('panel: the menu asks before discarding, and asking twice keeps the question', async () => {
  await tab('Changes');
  await panel.fromMenu(row('session.ts'), 'Discard Changes');
  await panel.fromMenu(row('session.ts'), 'Discard Changes');
  assert.ok(body().querySelector('.confirm') !== null);
  assert.deepEqual(panel.requests('file.discard'), []);
  await panel.click(body().querySelector('.confirm .danger'));
  assert.deepEqual(panel.requests('file.discard'), [
    { path: API, files: ['src/auth/session.ts'], changeGroup: 'unstaged' },
  ]);
});

test('panel: a folder menu runs the same actions as its buttons', async () => {
  await tab('Changes');
  await panel.click(panel.document.querySelector('button[aria-label="Tree by folder"]'));
  const changes = (): Element =>
    [...body().querySelectorAll('details')].find(
      (d) => d.querySelector(':scope > summary .stitle')?.textContent === 'Changes',
    )!;
  const src = (): Element => changes().querySelector('details.dir')!;
  assert.deepEqual(buttons(src()).slice(0, 3), [
    'Discard folder changes',
    'Stage folder',
    'Bookmark: show it in the Bookmarks tab',
  ]);
  await rightClick(src().querySelector('summary')!);
  assert.deepEqual(menu(), ['Reveal in Finder', '-', 'Stage Folder', '-', 'Bookmark', '-', 'Discard Folder Changes']);
  await panel.fromMenu(src().querySelector('summary'), 'Stage Folder');
  const staged = panel.requests('file.stage') as { files: string[]; op: string }[];
  assert.deepEqual(
    staged.map((s) => [s.op, [...s.files].sort()]),
    [['stage', ['src/auth/new.ts', 'src/auth/old.ts', 'src/auth/session.ts', 'src/gone.ts']]],
  );
  await panel.fromMenu(src().querySelector('summary'), 'Discard Folder Changes');
  assert.ok(body().querySelector('.confirm') !== null);
  assert.deepEqual(panel.requests('file.discard'), []);
  await panel.click(panel.document.querySelector('button[aria-label="Flat list"]'));

  await tab('Explorer');
  await rightClick(folder('src').querySelector('summary')!);
  assert.deepEqual(menu(), [
    'Reveal in Finder',
    '-',
    'Stage Folder',
    'Unstage Folder',
    'Show in Changes',
    '-',
    'Bookmark',
    '-',
    'New File…',
    'New Folder…',
    '-',
    'Delete',
  ]);
});

test('panel: a missing bookmark offers its diffs, stage and star in the menu', async () => {
  await tab('Bookmarks');
  await rightClick(row('src/gone.ts'));
  assert.deepEqual(menu(), ['Open Diff', 'Open Native Diff', '-', 'Stage', 'Show in Changes', '-', 'Remove Bookmark']);
});

test('panel: a folder menu stages only what the path search lists, like its button', async () => {
  await openExplorer();
  await panel.type(body().querySelector('#q-explorer'), 'session');
  await panel.fromMenu(folder('src').querySelector('summary'), 'Stage Folder');
  assert.deepEqual(panel.requests('file.stage'), [{ path: API, files: ['src/auth/session.ts'], op: 'stage' }]);
  await panel.type(body().querySelector('#q-explorer'), '');
});

const FINDER = 'Reveal in Finder';

test('panel: a file menu reveals the file in Finder', async () => {
  await tab('Changes');
  await panel.fromMenu(row('session.ts'), FINDER);
  await openExplorer();
  await panel.fromMenu(row('session.ts'), FINDER);
  const input = { path: API, file: 'src/auth/session.ts' };
  assert.deepEqual(panel.requests('file.revealInFinder'), [input, input]);
});

test('panel: a folder menu reveals the folder in Finder', async () => {
  await openExplorer();
  await panel.fromMenu(folder('src').querySelector('summary'), FINDER);
  await tab('Changes');
  await panel.click(panel.document.querySelector('button[aria-label="Tree by folder"]'));
  await panel.fromMenu(body().querySelector('details.dir > summary'), FINDER);
  await panel.click(panel.document.querySelector('button[aria-label="Flat list"]'));
  const input = { path: API, file: 'src' };
  assert.deepEqual(panel.requests('file.revealInFinder'), [input, input]);
});

test('panel: the empty area menu reveals the repository in Finder', async () => {
  await tab('Explorer');
  await panel.fromMenu(body().querySelector('.list'), FINDER);
  assert.deepEqual(panel.requests('file.revealInFinder'), [{ path: API, file: '' }]);
});

test('panel: a missing entry has no Reveal in Finder item', async () => {
  await tab('Changes');
  await rightClick(row('old.ts'));
  assert.equal(menu().includes(FINDER), false);
  await tab('Bookmarks');
  await rightClick(row('src/gone.ts'));
  assert.equal(menu().includes(FINDER), false);
});

test('panel: a failed reveal in Finder shows the error', async () => {
  await openExplorer();
  await panel.fromMenu(row('README.md'), FINDER);
  assert.ok(panel.document.body.textContent?.includes('no Finder'));
});
