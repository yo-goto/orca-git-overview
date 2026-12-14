import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';

import type { ChangedFile } from '../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

const ROOT = '/Users/dev/work';
const DOCS = `${ROOT}/docs`;

const INFRA_FILES: readonly ChangedFile[] = [{ path: 'README.md', statusLetter: 'M', changeGroup: 'unstaged' }];
let infraFails = false;

type Input = { readonly path: string };

const filesOf = (input: unknown): readonly ChangedFile[] => {
  const { path } = input as Input;
  return path === `${ROOT}/infra` ? INFRA_FILES : [];
};

let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'all-bookmarks', {
    'repo.files': (input) => ({ files: filesOf(input), total: filesOf(input).length }),
    'repo.tree': (input) => {
      if (infraFails && (input as Input).path === `${ROOT}/infra`) throw new Error('boom');
      const paths = ['package.json', 'README.md', 'docs/auth.md', 'src/auth/session.ts'];
      return { paths, dirs: [], total: paths.length };
    },
    'file.open': () => ({ opened: true }),
    'file.stage': () => ({ ok: true }),
  });
});
beforeEach(async () => {
  infraFails = false;
  panel.document.dispatchEvent(new panel.document.defaultView!.KeyboardEvent('keydown', { key: 'Escape' }));
  if (view() !== null) await toggle();
  await panel.pick('api');
  await toggle();
  await filter('');
  panel.calls.length = 0;
});
afterAll(() => panel.close());

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
const view = (): Element | null => panel.document.querySelector('.all-bookmarks');
const toggle = () => panel.click(panel.document.querySelector('.header button[aria-label="Bookmarks of all repos"]'));
const title = (d: Element): string => d.querySelector(':scope > summary .stitle')?.textContent ?? '';
const headings = (): Element[] => [...panel.document.querySelectorAll('.all-bookmarks-body > .list > details')];
const heading = (name: string): Element => headings().find((d) => title(d) === name)!;
const row = (repo: string, name: string): Element =>
  [...heading(repo).querySelectorAll('.row')].find((r) => r.querySelector('.fname')?.textContent === name)!;
const button = (el: Element, label: string): Element | null => el.querySelector(`button[aria-label="${label}"]`);
const tabOn = (): string | null | undefined =>
  panel.document.querySelector('.pane-repo .tab.on')?.getAttribute('aria-label');
const selected = (): string | null | undefined => panel.document.querySelector('.row.repo.cur .fname')?.textContent;
const rightClick = async (el: Element): Promise<void> => {
  const MouseEvent = panel.document.defaultView!.MouseEvent;
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
  await settle();
};
const filter = (text: string) => panel.type(panel.document.querySelector('#q-all-bookmarks'), text);

test('all bookmarks: one heading for each repo with a bookmark, in the order of the repo list', () => {
  assert.deepEqual(headings().map(title), ['api', 'web', 'docs', 'infra']);
  assert.equal(panel.document.querySelector('.pane'), null);
});

test('all bookmarks: the star brings the panes back, and the choice is stored', async () => {
  assert.equal(panel.storage.get('allBookmarks'), true);
  await toggle();
  assert.equal(view(), null);
  assert.equal(panel.document.querySelectorAll('.pane').length, 2);
  assert.equal(panel.storage.get('allBookmarks'), false);
});

test('all bookmarks: a row opens the file of its own repo, not of the selected one', async () => {
  await panel.click(row('web', 'package.json'));
  assert.deepEqual(panel.requests('file.open'), [{ repoPath: `${ROOT}/web`, file: 'package.json' }]);
});

test('all bookmarks: stage takes the changes of the repo of the row and reads that repo again', async () => {
  await panel.click(button(row('infra', 'README.md'), 'Stage (git add)'));
  assert.deepEqual(panel.requests('file.stage'), [{ path: `${ROOT}/infra`, files: ['README.md'], op: 'stage' }]);
  assert.deepEqual(panel.requests('repo.tree'), [{ path: `${ROOT}/infra` }]);
});

test('all bookmarks: a repo that cannot be read says so under its heading, the others stay', async () => {
  await toggle();
  await toggle();
  infraFails = true;
  await panel.click(panel.document.querySelector('.header button[aria-label="Refresh all repos"]'));
  assert.notEqual(row('web', 'package.json'), undefined);
  assert.equal(panel.document.querySelector('.header .notice.err')?.textContent, 'boom');
  assert.notEqual(row('infra', 'README.md'), undefined, 'a failed reload keeps the rows');
});

test('all bookmarks: the path filter leaves only the repos with a match', async () => {
  await filter('package');
  assert.deepEqual(headings().map(title), ['web']);
  await filter('nothing-like-this');
  assert.equal(headings().length, 0);
  assert.equal(panel.document.querySelector('.all-bookmarks-body')?.textContent, 'No files match "nothing-like-this"');
  await filter('');
});

test('all bookmarks: Only with changes drops the clean bookmarks', async () => {
  const onlyChanged = () => panel.click(button(view()!, 'Only with changes'));
  await onlyChanged();
  // web's file is clean and goes; a clean folder bookmark stays, as in the tab
  assert.deepEqual(headings().map(title), ['api', 'docs', 'infra']);
  await onlyChanged();
});

test('all bookmarks: the button of a heading opens the whole Changes tab of that repo', async () => {
  // A query left in the Changes tab would hide part of the repo
  await toggle();
  await panel.pick('infra'); // the one repo with changes, so it has a search box
  await panel.click(panel.document.querySelector('.pane-repo button.tab[aria-label="Changes"]'));
  await panel.type(panel.document.querySelector('#q-changes'), 'leftover');
  await toggle();
  await panel.click(button(heading('infra'), 'Show the changes of this repo'));
  assert.equal(view(), null);
  assert.equal(selected(), 'infra');
  assert.equal(tabOn(), 'Changes');
  assert.equal(panel.document.querySelector<HTMLInputElement>('#q-changes')?.value, '');
});

test('all bookmarks: Show in Changes selects the repo of the row and filters to its path', async () => {
  await rightClick(row('infra', 'README.md'));
  const item = [...panel.document.querySelectorAll('.menu-item')].find((b) => b.textContent === 'Show in Changes');
  await panel.click(item ?? null);
  assert.equal(view(), null);
  assert.equal(selected(), 'infra');
  assert.equal(tabOn(), 'Changes');
  assert.equal(panel.document.querySelector<HTMLInputElement>('#q-changes')?.value, 'README.md');
});

test('all bookmarks: the panes come back where they were scrolled, and the saved scroll is kept', async () => {
  await toggle();
  const body = () => panel.document.querySelector<HTMLElement>('.pane-repo > .pane-body')!;
  body().scrollTop = 40;
  await toggle();
  panel.document.querySelector('#app')!.dispatchEvent(new panel.document.defaultView!.Event('scroll'));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((panel.storage.get('view') as { scroll: number }).scroll, 40);
  await toggle();
  assert.equal(body().scrollTop, 40);
});

// Last: it changes the stored bookmarks
test('all bookmarks: removing the last bookmark of a repo drops its heading', async () => {
  await panel.click(button(heading('docs').querySelector('.tree details.dir > summary')!, 'Remove the bookmark'));
  assert.deepEqual(headings().map(title), ['api', 'web', 'infra']);
  assert.equal((panel.storage.get('bookmarks') as Record<string, unknown>)[DOCS], undefined);
});
