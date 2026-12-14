import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile, ChangeGroup } from '../../src/protocol/protocol';

import {
  changeSections,
  discardDirPrompt,
  discardPrompt,
  discardRequests,
  discardable,
  hasHistory,
  opensFile,
  stageRequest,
  stageable,
} from '../../src/core/repo/changes';

const file = (path: string, changeGroup: ChangeGroup, statusLetter = 'M', origPath?: string): ChangedFile => ({
  path,
  changeGroup,
  statusLetter,
  ...(origPath !== undefined ? { origPath } : {}),
});

const files = [
  file('b.ts', 'unstaged'),
  file('a.txt', 'untracked', '?'),
  file('c.ts', 'staged'),
  file('d.ts', 'conflict', 'U'),
];
const shape = (layout: 'split' | 'vscode') =>
  changeSections(files, layout).map((s) => [s.title, s.items.map((f) => f.path)]);

test('changeSections: vscode puts untracked files under Changes, sorted by path', () => {
  assert.deepEqual(shape('vscode'), [
    ['changeGroupConflicts', ['d.ts']],
    ['changeGroupStaged', ['c.ts']],
    ['changeGroupChanges', ['a.txt', 'b.ts']],
  ]);
});

test('changeSections: split keeps untracked files apart', () => {
  assert.deepEqual(shape('split'), [
    ['changeGroupConflicts', ['d.ts']],
    ['changeGroupStaged', ['c.ts']],
    ['changeGroupChanges', ['b.ts']],
    ['changeGroupUntracked', ['a.txt']],
  ]);
});

test('changeSections: sorts every section by the chosen key', () => {
  const list = [file('z.md', 'unstaged'), file('a.ts', 'unstaged', 'D'), file('m.ts', 'untracked', '?')];
  assert.deepEqual(
    changeSections(list, 'split', 'status').map((s) => s.items.map((f) => f.path)),
    [['a.ts', 'z.md'], ['m.ts']],
  );
  assert.deepEqual(
    changeSections(list, 'vscode', 'ext').map((s) => s.items.map((f) => f.path)),
    [['z.md', 'a.ts', 'm.ts']],
  );
});

test('changeSections: empty sections are left out', () => {
  assert.deepEqual(changeSections([], 'split'), []);
});

test('stageRequest: unstaging a rename resets both paths, once each', () => {
  const list = [file('new.ts', 'staged', 'R', 'old.ts'), file('old.ts', 'staged', 'A')];
  assert.deepEqual(stageRequest(list), { op: 'unstage', files: ['new.ts', 'old.ts'] });
});

test('stageRequest: staging adds only the current path', () => {
  assert.deepEqual(stageRequest([file('new.ts', 'unstaged', 'R', 'old.ts')]), { op: 'stage', files: ['new.ts'] });
  assert.deepEqual(stageRequest([file('a.txt', 'untracked', '?')]), { op: 'stage', files: ['a.txt'] });
});

test('stageable: conflicted files are never staged in bulk', () => {
  assert.deepEqual(
    stageable(files).map((f) => f.path),
    ['b.ts', 'a.txt', 'c.ts'],
  );
});

test('opensFile: a click opens the file only when set to, and never a deleted one', () => {
  assert.equal(opensFile(file('a', 'unstaged'), true), true);
  assert.equal(opensFile(file('a', 'unstaged'), false), false);
  assert.equal(opensFile(file('a', 'unstaged', 'D'), true), false);
});

test('hasHistory: untracked files have none', () => {
  assert.equal(hasHistory(file('a', 'untracked', '?')), false);
  assert.equal(hasHistory(file('a', 'staged')), true);
});

test('discardable: only unstaged and untracked files, and untracked ones warn about deletion', () => {
  assert.deepEqual(
    (['staged', 'unstaged', 'untracked', 'conflict'] as ChangeGroup[]).map((g) => discardable(file('a', g))),
    [false, true, true, false],
  );
  assert.equal(discardPrompt(file('a', 'unstaged')), 'confirmDiscard');
  assert.equal(discardPrompt(file('a', 'untracked', '?')), 'confirmDelete');
});

test('discardRequests: changed files first, then untracked ones, never staged or conflicted', () => {
  const list = [
    file('d/new.ts', 'untracked', '?'),
    file('d/a.ts', 'unstaged'),
    file('d/a.ts', 'staged'),
    file('d/c.ts', 'conflict', 'U'),
    file('d/b.ts', 'unstaged', 'D'),
  ];
  assert.deepEqual(discardRequests(list), [
    { changeGroup: 'unstaged', files: ['d/a.ts', 'd/b.ts'] },
    { changeGroup: 'untracked', files: ['d/new.ts'] },
  ]);
  assert.deepEqual(discardRequests([file('d/a.ts', 'staged')]), []);
});

test('discardDirPrompt: counts the files and warns only when untracked ones would be deleted', () => {
  assert.deepEqual(discardDirPrompt([file('d/a', 'unstaged'), file('d/b', 'staged')], 'd/'), [
    { key: 'confirmDiscardDir', vars: { n: 1, dir: 'd/' } },
  ]);
  assert.deepEqual(discardDirPrompt([file('d/a', 'unstaged'), file('d/n', 'untracked', '?')], 'd/'), [
    { key: 'confirmDiscardDir', vars: { n: 2, dir: 'd/' } },
    { key: 'confirmDeleteDir', vars: { n: 1 } },
  ]);
  assert.deepEqual(discardDirPrompt([file('a', 'unstaged'), file('b', 'unstaged')], undefined), [
    { key: 'confirmDiscardAll', vars: { n: 2 } },
  ]);
});
