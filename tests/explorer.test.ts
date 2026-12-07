import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explorerFiles, folderCodes } from '../shared/explorer';
import type { ChangedFile, FileGroup } from '../src/protocol';

const change = (path: string, code: string, group: FileGroup, origPath?: string): ChangedFile => ({
  path,
  ...(origPath ? { origPath } : {}),
  code,
  group,
  added: null,
  deleted: null,
});

test('explorerFiles: clean files have no code and are sorted by path', () => {
  assert.deepEqual(explorerFiles(['src/b.ts', 'B.md', 'a.md', 'src/a.ts'], []), [
    { path: 'a.md', code: null },
    { path: 'B.md', code: null },
    { path: 'src/a.ts', code: null },
    { path: 'src/b.ts', code: null },
  ]);
});

test('explorerFiles: a staged deletion missing from the listing still appears', () => {
  assert.deepEqual(explorerFiles(['keep.ts'], [change('gone.ts', 'D', 'staged')]), [
    { path: 'gone.ts', code: 'D' },
    { path: 'keep.ts', code: null },
  ]);
});

test('explorerFiles: staged M plus unstaged D shows D whatever the order', () => {
  const staged = change('x.ts', 'M', 'staged');
  const unstaged = change('x.ts', 'D', 'unstaged');
  assert.deepEqual(explorerFiles(['x.ts'], [staged, unstaged]), [{ path: 'x.ts', code: 'D' }]);
  assert.deepEqual(explorerFiles(['x.ts'], [unstaged, staged]), [{ path: 'x.ts', code: 'D' }]);
});

test('explorerFiles: a staged new file modified again stays A', () => {
  assert.deepEqual(explorerFiles(['n.ts'], [change('n.ts', 'A', 'staged'), change('n.ts', 'M', 'unstaged')]), [
    { path: 'n.ts', code: 'A' },
  ]);
});

test('explorerFiles: untracked files are marked ?', () => {
  assert.deepEqual(explorerFiles(['new.ts', 'old.ts'], [change('new.ts', '?', 'untracked')]), [
    { path: 'new.ts', code: '?' },
    { path: 'old.ts', code: null },
  ]);
});

test('explorerFiles: a rename shows the new path only', () => {
  assert.deepEqual(explorerFiles(['src/new.ts'], [change('src/new.ts', 'R', 'staged', 'old.ts')]), [
    { path: 'src/new.ts', code: 'R' },
  ]);
});

test('folderCodes: a folder takes the strongest code of its descendants, clean folders are absent', () => {
  const files = explorerFiles(
    ['docs/r.md', 'src/a/x.ts', 'src/b.ts', 'src/c.ts'],
    [change('src/a/x.ts', 'M', 'unstaged'), change('src/b.ts', 'D', 'unstaged'), change('src/c.ts', '?', 'untracked')],
  );
  assert.deepEqual(
    folderCodes(files),
    new Map([
      ['src', 'D'],
      ['src/a', 'M'],
    ]),
  );
});
