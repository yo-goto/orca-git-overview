import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, test } from 'vitest';

import { SCENARIOS } from '../../tools/preview/fixtures';
import { mountPanel, type MountedPanel } from '../panel-harness';

type Gate = { readonly wait: Promise<void>; readonly open: () => void };

const gate = (): Gate => {
  let open = (): void => {};
  const wait = new Promise<void>((r) => {
    open = r;
  });
  return { wait, open };
};

let commitGate: Gate | undefined;
let readGate: Gate | undefined;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    'repo.commit': async () => {
      await commitGate?.wait;
      return { ok: true };
    },
    'repo.status': async (input) => {
      await readGate?.wait;
      const before = SCENARIOS.changes.handlers['repo.status']!(input as { path: string });
      return before.error === undefined ? { ...before, staged: 0, ahead: before.ahead + 1 } : before;
    },
  });
});
after(() => panel.close());

const commitButton = (): HTMLButtonElement | null => panel.document.querySelector('.commit-box button');
const commitBox = (): HTMLTextAreaElement | null => panel.document.querySelector('#commit-msg');
const repoRow = (name: string): Element | undefined =>
  [...panel.document.querySelectorAll('.item.repo')].find((r) => r.querySelector('.fname')?.textContent === name);

test('panel: the commit button is dimmed from the click until the repo is read again', async () => {
  await panel.pick('api');
  assert.equal(commitButton()?.disabled, false);

  commitGate = gate();
  readGate = gate();
  await panel.type(commitBox(), 'feat: refresh tokens');
  await panel.click(commitButton());
  assert.equal(commitButton()?.disabled, true, 'dimmed while git commit runs');
  assert.equal(commitButton()?.textContent, 'Committing...');

  commitGate.open();
  await settle();
  assert.equal(commitButton()?.disabled, true, 'still dimmed while the repo is read again');

  readGate.open();
  await settle();
  assert.equal(commitButton()?.disabled, false, 'bright again once it is read');
  assert.equal(commitButton()?.textContent, 'Commit');
  assert.equal(repoRow('api')?.querySelector('.arrows')?.textContent, '↑3 ↓0', 'the list shows the repo as read');
  assert.equal(panel.requests('repos.list').length, 1, 'only the first scan');
});
