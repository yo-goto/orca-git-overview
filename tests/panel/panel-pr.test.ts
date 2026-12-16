import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';

import type { PrOutcome } from '../../src/protocol/protocol';

import { mountPanel, type MountedPanel } from './panel-harness';

const pr = (over: Partial<Extract<PrOutcome, { ok: true }>['pr']> = {}): PrOutcome => ({
  ok: true,
  pr: {
    number: 7,
    title: 'Add the token refresh',
    state: 'open',
    isDraft: false,
    url: 'https://github.com/o/r/pull/7',
    baseRefName: 'main',
    headRefName: 'feat/refresh',
    headRefOid: 'a'.repeat(40),
    totalFiles: 1,
    files: ['src/auth.ts'],
    checks: 'none',
    ...over,
  },
});

let answer: () => PrOutcome = () => pr();
let panel: MountedPanel;
beforeAll(async () => {
  panel = await mountPanel(Window, 'pr', { 'repo.pr': () => answer(), 'pr.diff.open': () => ({ opened: true }) });
});
afterAll(() => panel.close());

const tabBody = (): string => panel.document.querySelector('.pane-repo > .pane-body')?.textContent ?? '';
const tab = (id: string): Element | null => panel.document.querySelector(`.tab[data-tab="${id}"]`);

test('pr: the tab shows the number, title, state and branches of the pull request of the branch', async () => {
  answer = () => pr({ checks: 'failing' });
  await panel.pick('api');
  assert.deepEqual(panel.requests('repo.pr').at(-1), { path: '/Users/dev/work/api' });
  const text = tabBody();
  assert.match(text, /#7/);
  assert.match(text, /Add the token refresh/);
  assert.match(text, /Open/);
  assert.match(text, /feat\/refresh/);
  assert.match(text, /main/);
  assert.match(text, /failing/i);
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
  await panel.click(panel.document.querySelector('.pr-file'));
  assert.deepEqual(panel.requests('pr.diff.open'), [{ path: '/Users/dev/work/api', number: 7, file: 'src/auth.ts' }]);
  assert.match(tabBody(), /2 unpushed commits/);
});
