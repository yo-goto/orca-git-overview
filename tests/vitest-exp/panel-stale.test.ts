import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

const FILE = 'src/auth/session.ts';

type Answer = (value: unknown) => void;

// Each request stays open until the test answers it, so answers can arrive in any order
let logs: Answer[] = [];
let branchLists: Answer[] = [];
const held = (queue: Answer[]) => new Promise((resolve) => queue.push(resolve));

let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    // Both repos list the same files
    'repo.files': () => ({ files: [{ path: FILE, code: 'M', group: 'unstaged' }], total: 1 }),
    'file.log': () => held(logs),
    'repo.branches': () => held(branchLists),
  });
});
beforeEach(() => {
  logs = [];
  branchLists = [];
});
after(() => panel.close());

const tab = (name: string): Element | null =>
  [...panel.document.querySelectorAll('.tab')].find((t) => t.textContent?.startsWith(name)) ?? null;
const historyButton = (): Element | null => panel.document.querySelector('.item [aria-label^="File history"]');
const answer = async (queue: Answer[], i: number, value: unknown): Promise<void> => {
  queue[i]!(value);
  for (let n = 0; n < 20; n++) await new Promise((r) => setTimeout(r, 0));
};
const commitList = (subject: string) => ({
  commits: [{ hash: 'aaaaaaa', author: 'Dev', at: 0, subject, path: FILE }],
  truncated: false,
});
const titles = (): (string | null)[] =>
  [...panel.document.querySelectorAll('.histlist .item .title')].map((e) => e.textContent);
const branchList = (name: string) => ({ branches: [{ name, remote: false, current: true, track: '' }] });

test('history: a late answer for another repo does not show under the same file name', async () => {
  await panel.pick('api');
  await panel.click(tab('Changes'));
  await panel.click(historyButton());
  await panel.pick('web');
  await panel.click(historyButton());
  await answer(logs, 0, commitList('commit of api'));
  assert.deepEqual(titles(), []);
  await answer(logs, 1, commitList('commit of web'));
  assert.deepEqual(titles(), ['commit of web']);
});

test('branches: an older answer does not replace the list after returning to the repo', async () => {
  await panel.pick('api');
  await panel.pick('web');
  await panel.pick('api');
  await panel.click(tab('Branches'));
  await answer(branchLists, 2, branchList('newer-branch'));
  await answer(branchLists, 0, branchList('older-branch'));
  assert.match(panel.document.body.textContent ?? '', /newer-branch/);
  assert.doesNotMatch(panel.document.body.textContent ?? '', /older-branch/);
});
