import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import type { PrOutcome } from '../../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

const pr = (over: Partial<Extract<PrOutcome, { ok: true }>['pr']> = {}): PrOutcome => ({
  ok: true,
  pr: {
    id: 'PR_7',
    number: 7,
    title: 'Add the token refresh',
    state: 'open',
    isDraft: false,
    url: 'https://github.com/o/r/pull/7',
    baseRefName: 'main',
    headRefName: 'feat/refresh',
    baseRefOid: 'c'.repeat(40),
    headRefOid: 'a'.repeat(40),
    totalFiles: 1,
    files: [{ path: 'src/auth.ts', statusLetter: 'M', additions: 12, deletions: 3, viewed: 'unviewed' }],
    commits: [{ oid: 'b'.repeat(40), headline: 'feat: refresh early', author: 'yo' }],
    body: 'Why this change',
    checks: [],
    ...over,
  },
});

let answer: () => PrOutcome = () => pr();
let viewedAnswer: () => unknown = () => ({ ok: true });
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'pr', {
    'repo.pr': () => answer(),
    'pr.diff.open': () => ({ opened: true }),
    'pr.file.viewed': () => viewedAnswer(),
  });
});
afterAll(() => panel.close());

const tabBody = (): string =>
  [...panel.document.querySelectorAll('.pane-repo > .pane-lead, .pane-repo > .pane-body')]
    .map((el) => el.textContent ?? '')
    .join('');
const checksSection = (): HTMLDetailsElement | null => panel.document.querySelector('details.pr-checks');
const reload = async (): Promise<void> => {
  await panel.pick('web');
  await panel.pick('api');
};
const toggle = async (details: HTMLDetailsElement | null, open: boolean): Promise<void> => {
  assert.ok(details !== null);
  details.open = open;
  const view = panel.document.defaultView;
  assert.ok(view !== null);
  details.dispatchEvent(new view.Event('toggle'));
};
const tab = (id: string): Element | null => panel.document.querySelector(`.tab[data-tab="${id}"]`);

test('pr: the tab shows the number, title, state and branches of the pull request of the branch', async () => {
  answer = () => pr({ checks: [{ name: 'test', state: 'failing' }] });
  await panel.pick('api');
  assert.deepEqual(panel.requests('repo.pr').at(-1), { path: '/Users/dev/work/api' });
  const text = tabBody();
  assert.match(text, /#7/);
  assert.match(text, /Add the token refresh/);
  assert.match(text, /Open/);
  assert.match(text, /feat\/refresh/);
  assert.match(text, /main/);
  assert.match(text, /1 failed/);
});

test('pr: a draft, a merged and a closed pull request are told apart', async () => {
  for (const [over, label] of [
    [{ isDraft: true }, /Draft/],
    [{ state: 'merged' as const }, /Merged/],
    [{ state: 'closed' as const }, /Closed/],
  ] as const) {
    answer = () => pr(over);
    await panel.pick('web');
    await panel.pick('api');
    assert.match(tabBody(), label);
  }
});

test('pr: gh is asked only while the tab is shown', async () => {
  answer = () => pr();
  await panel.pick('api');
  await panel.click(tab('changes'));
  panel.calls.length = 0;
  await panel.pick('web');
  await panel.pick('api');
  assert.deepEqual(panel.requests('repo.pr'), []);
  await panel.click(tab('pr'));
  assert.deepEqual(panel.requests('repo.pr'), [{ path: '/Users/dev/work/api' }]);
});

test('pr: each way gh can fail has its own message', async () => {
  await panel.click(tab('pr'));
  for (const [reason, text] of [
    ['gh-missing', /gh.*not found/i],
    ['unauthenticated', /gh auth login/],
    ['no-pull-request', /No pull request for this branch/],
    ['unreadable', /cannot read/],
    ['failed', /no git remotes found/],
  ] as const) {
    answer = () => ({ ok: false, reason, error: 'no git remotes found' });
    await panel.pick('web');
    await panel.pick('api');
    assert.match(tabBody(), text, reason);
  }
});

test('pr: a request that throws shows the error in the tab', async () => {
  answer = () => {
    throw new Error('worker exploded');
  };
  await panel.pick('web');
  await panel.pick('api');
  assert.match(tabBody(), /worker exploded/);
});

test('pr: automatic rescans do not contact GitHub and manual refresh does', async () => {
  answer = () => pr();
  await panel.click(tab('pr'));
  panel.calls.length = 0;
  const { refresh, refreshRepo } = await import('../../src/panel/loaders');
  await refresh();
  await refreshRepo('/Users/dev/work/api');
  assert.deepEqual(panel.requests('repo.pr'), []);
  await panel.click(panel.document.querySelector('.pane-repo button[aria-label="Refresh this repo"]'));
  assert.equal(panel.requests('repo.pr').length, 1);
});

test('panel: opening a PR file requests the PR diff', async () => {
  answer = () => ({ ...pr(), unpushed: 2 });
  await panel.pick('api');
  panel.calls.length = 0;
  await panel.click(panel.document.querySelector('.pr-files .list .row'));
  assert.deepEqual(panel.requests('pr.diff.open'), [
    { path: '/Users/dev/work/api', number: 7, base: 'c'.repeat(40), head: 'a'.repeat(40), file: 'src/auth.ts' },
  ]);
  assert.match(tabBody(), /2 unpushed commits/);
});

test('pr: the title stays above the scrolling sections', async () => {
  answer = () => pr();
  await reload();
  const lead = panel.document.querySelector('.pane-repo > .pane-lead')?.textContent ?? '';
  assert.match(lead, /Add the token refresh/);
  const body = panel.document.querySelector('.pane-repo > .pane-body')?.textContent ?? '';
  assert.doesNotMatch(body, /Add the token refresh/);
});

test('pr: the checks section opens only when a check is failing or pending', async () => {
  for (const [state, open] of [
    ['passing', false],
    ['failing', true],
    ['pending', true],
  ] as const) {
    answer = () => pr({ checks: [{ name: 'test', state }] });
    await reload();
    assert.equal(checksSection()?.open, open, state);
  }
});

test('pr: closing failing checks does not open them once they pass', async () => {
  answer = () => pr({ checks: [{ name: 'test', state: 'failing' }] });
  await reload();
  await toggle(checksSection(), false);
  answer = () => pr({ checks: [{ name: 'test', state: 'passing' }] });
  await reload();
  assert.equal(checksSection()?.open, false);
  answer = () => pr({ checks: [{ name: 'test', state: 'failing' }] });
  await reload();
  assert.equal(checksSection()?.open, false);
  await toggle(checksSection(), true);
});

test('pr: opening the description requests the full text', async () => {
  answer = () => pr();
  await reload();
  const description = panel.document.querySelector<HTMLDetailsElement>('details.pr-description');
  assert.equal(description?.open, false);
  await toggle(description, true);
  assert.match(description?.textContent ?? '', /Why this change/);
  panel.calls.length = 0;
  await panel.click(panel.document.querySelector('.pr-description-open button'));
  assert.deepEqual(panel.requests('pr.description.open'), [{ path: '/Users/dev/work/api', number: 7 }]);
});

test('pr: the title link and a check row open their page on GitHub', async () => {
  answer = () => pr({ checks: [{ name: 'test', state: 'failing', url: 'https://github.com/o/r/actions/runs/1' }] });
  await reload();
  panel.calls.length = 0;
  await panel.click(panel.document.querySelector('.pane-lead .pr-open button'));
  await panel.click(panel.document.querySelector('.pr-check'));
  assert.deepEqual(panel.requests('shell.openExternal'), [
    'https://github.com/o/r/pull/7',
    'https://github.com/o/r/actions/runs/1',
  ]);
});

test('pr: a file row shows its status and line counts', async () => {
  answer = () => pr();
  await reload();
  const row = panel.document.querySelector('.pr-files .list .row')?.textContent ?? '';
  for (const part of [/auth\.ts/, /\+12/, /−3/, /M/]) assert.match(row, part);
});

test('pr: the files switch between a tree and a flat list like the changes', async () => {
  answer = () => pr();
  await reload();
  const folders = (): number => panel.document.querySelectorAll('.pr-files details.dir').length;
  const view = (name: string) => panel.document.querySelector(`.pr-files > summary button[aria-label="${name}"]`);
  await panel.click(view('Tree by folder'));
  assert.equal(folders(), 1);
  await panel.click(view('Flat list'));
  assert.equal(folders(), 0);
});

test('pr: the commits are listed closed, with the unpushed count on the heading', async () => {
  answer = () => ({ ...pr(), unpushed: 2 });
  await reload();
  const commits = panel.document.querySelector<HTMLDetailsElement>('details.pr-commits');
  assert.match(commits?.querySelector('summary')?.textContent ?? '', /2 unpushed/);
  assert.equal(commits?.open, false);
  await toggle(commits, true);
  assert.match(commits?.textContent ?? '', /feat: refresh early/);
  assert.match(commits?.textContent ?? '', /bbbbbbb/);
});

const box = (): Element | null => panel.document.querySelector('.pr-files .pr-viewed');
const filesHeading = (): string => panel.document.querySelector('.pr-files > summary')?.textContent ?? '';
const viewedFile = (viewed: 'unviewed' | 'viewed' | 'changed') => [
  { path: 'src/auth.ts', statusLetter: 'M', additions: 1, deletions: 0, viewed },
];

test('pr: checking a file sends the viewed mark without opening the diff', async () => {
  answer = () => pr();
  await reload();
  assert.match(filesHeading(), /0\/1 viewed/);
  panel.calls.length = 0;
  await panel.click(box());
  assert.deepEqual(panel.requests('pr.file.viewed'), [
    {
      path: '/Users/dev/work/api',
      url: 'https://github.com/o/r/pull/7',
      id: 'PR_7',
      file: 'src/auth.ts',
      viewed: true,
    },
  ]);
  assert.deepEqual(panel.requests('pr.diff.open'), []);
  assert.equal(box()?.getAttribute('aria-checked'), 'true');
  assert.match(filesHeading(), /1\/1 viewed/);
});

test('pr: a failed viewed change is rolled back with a reason', async () => {
  answer = () => pr({ files: viewedFile('viewed') });
  for (const [failing, reason] of [
    [() => ({ ok: false, error: 'not accessible' }), /Viewed was not saved: not accessible/],
    [
      () => {
        throw new Error('worker exploded');
      },
      /Viewed was not saved: .*worker exploded/,
    ],
  ] as const) {
    viewedAnswer = failing;
    await reload();
    await panel.click(box());
    assert.equal(box()?.getAttribute('aria-checked'), 'true');
    assert.match(panel.document.body.textContent ?? '', reason);
  }
  viewedAnswer = () => ({ ok: true });
});

test('pr: a file changed since it was viewed is unchecked and marked until viewed again', async () => {
  answer = () => pr({ files: viewedFile('changed') });
  await reload();
  const row = (): string => panel.document.querySelector('.pr-files .list .row')?.textContent ?? '';
  assert.equal(box()?.getAttribute('aria-checked'), 'false');
  assert.match(row(), /Updated/);
  await panel.click(box());
  assert.equal(box()?.getAttribute('aria-checked'), 'true');
  assert.doesNotMatch(row(), /Updated/);
});
