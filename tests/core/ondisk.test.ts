import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { onDisk } from '../../src/core/repo/explorer';

const change = (path: string, changeGroup: ChangedFile['changeGroup'], statusLetter: string): ChangedFile => ({
  path,
  changeGroup,
  statusLetter,
});
const tree = { paths: ['a/kept.ts', 'a/gone.ts', 'b/gone.ts'], dirs: ['empty/'], total: 3 };
const changes = [change('a/gone.ts', 'unstaged', 'D'), change('b/gone.ts', 'staged', 'D')];

test('onDisk: a deleted file is gone unless it was made again', () => {
  assert.equal(onDisk('a/gone.ts', tree, changes), false);
  assert.equal(onDisk('a/kept.ts', tree, changes), true);
  assert.equal(onDisk('b/gone.ts', tree, [...changes, change('b/gone.ts', 'untracked', '?')]), true);
});

test('onDisk: a folder is gone when nothing is left in it', () => {
  assert.equal(onDisk('a/', tree, changes), true);
  assert.equal(onDisk('b/', tree, changes), false);
  assert.equal(onDisk('empty/', tree, changes), true);
});

test('onDisk: a folder is kept when it holds an empty folder', () => {
  assert.equal(onDisk('e/', { ...tree, dirs: ['e/sub/'] }, changes), true);
});

test('onDisk: a cut-short file list keeps a folder, never a deleted file', () => {
  assert.equal(onDisk('a/gone.ts', { ...tree, total: 10 }, changes), false);
  assert.equal(onDisk('b/', { ...tree, total: 10 }, changes), true);
});
