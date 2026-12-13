import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, beforeAll as before, beforeEach, test } from 'vitest';

import { mountPanel, type MountedPanel } from '../panel-harness';

const API = '/Users/dev/work/api';
const FILE = 'src/auth/session.ts';

let mode: 'commits' | 'empty' | 'fail' = 'commits';
let panel: MountedPanel;
before(async () => {
  panel = await mountPanel(Window, 'changes', {
    'file.log': () => {
      if (mode === 'fail') throw new Error('git log failed');
      if (mode === 'empty') return { commits: [], truncated: false };
      return {
        commits: [
          { hash: 'bbbbbbb', author: 'Dev', at: 0, subject: 'rename it', path: FILE },
          { hash: 'aaaaaaa', author: 'Dev', at: 0, subject: 'add it', path: 'src/old.ts' },
        ],
        truncated: true,
      };
    },
    'file.diff.open': () => ({ opened: true }),
  });
});
beforeEach(async () => {
  await panel.pick('api');
  panel.calls.length = 0;
});
after(() => panel.close());

const text = (): string => panel.document.body.textContent ?? '';
const historyButton = (file: string): Element | null =>
  [...panel.document.querySelectorAll('.item')]
    .find((row) => row.textContent?.includes(file.split('/').at(-1)!))
    ?.querySelector('[aria-label^="File history"]') ?? null;
const commits = (): Element[] => [...panel.document.querySelectorAll('.histlist .item')];

test('history: lists the commits of the file, with the old name and the cap', async () => {
  mode = 'commits';
  await panel.click(historyButton(FILE));
  assert.deepEqual(panel.requests('file.log'), [{ path: API, file: FILE }]);
  assert.deepEqual(
    commits().map((c) => c.querySelector('.title')?.textContent),
    ['rename it', 'add it'],
  );
  assert.match(commits()[1]?.textContent ?? '', /src\/old\.ts/);
  assert.match(text(), /first 200/i);
});

test('history: picking a commit opens its change of the file under the name it had then', async () => {
  mode = 'commits';
  await panel.click(historyButton(FILE));
  await panel.click(commits()[1]!);
  const [req] = panel.requests('file.diff.open') as { path: string; file: string; hash: string }[];
  assert.deepEqual([req?.path, req?.file, req?.hash], [API, 'src/old.ts', 'aaaaaaa']);
});

test('history: the close button removes it', async () => {
  mode = 'commits';
  await panel.click(historyButton(FILE));
  await panel.click(panel.document.querySelector('[aria-label="Close history"]'));
  assert.equal(panel.document.querySelector('.inline-hist'), null);
});

test('history: the history button closes an open history', async () => {
  mode = 'commits';
  await panel.click(historyButton(FILE));
  await panel.click(historyButton(FILE));
  assert.equal(panel.document.querySelector('.inline-hist'), null);
  assert.equal(panel.requests('file.log').length, 1);
});

test('history: a file without commits says so', async () => {
  mode = 'empty';
  await panel.click(historyButton(FILE));
  assert.match(text(), /No commits for this file\./);
});

test('history: a failed load shows the error', async () => {
  mode = 'fail';
  await panel.click(historyButton(FILE));
  assert.match(text(), /History: git log failed/);
});
