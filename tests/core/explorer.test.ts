import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile, ChangeGroup } from '../../src/protocol/protocol';

import { agentRef, explorerFiles, folderStatusLetters } from '../../src/core/repo/explorer';

const change = (path: string, statusLetter: string, changeGroup: ChangeGroup, origPath?: string): ChangedFile => ({
  path,
  ...(origPath !== undefined ? { origPath } : {}),
  statusLetter,
  changeGroup,
});

test('explorerFiles: clean files have no statusLetter and are sorted by path', () => {
  assert.deepEqual(explorerFiles(['src/b.ts', 'B.md', 'a.md', 'src/a.ts'], []), [
    { path: 'a.md', statusLetter: undefined },
    { path: 'B.md', statusLetter: undefined },
    { path: 'src/a.ts', statusLetter: undefined },
    { path: 'src/b.ts', statusLetter: undefined },
  ]);
});

test('explorerFiles: deleted files are left out', () => {
  assert.deepEqual(
    explorerFiles(['keep.ts', 'gone.ts'], [change('gone.ts', 'D', 'unstaged'), change('old.ts', 'D', 'staged')]),
    [{ path: 'keep.ts', statusLetter: undefined }],
  );
});

test('explorerFiles: staged M plus unstaged D is left out whatever the order', () => {
  const staged = change('x.ts', 'M', 'staged');
  const unstaged = change('x.ts', 'D', 'unstaged');
  assert.deepEqual(explorerFiles(['x.ts'], [staged, unstaged]), []);
  assert.deepEqual(explorerFiles(['x.ts'], [unstaged, staged]), []);
});

test('explorerFiles: a file removed from the index but kept on disk shows as untracked', () => {
  assert.deepEqual(explorerFiles(['x.ts'], [change('x.ts', 'D', 'staged'), change('x.ts', '?', 'untracked')]), [
    { path: 'x.ts', statusLetter: '?' },
  ]);
});

test('explorerFiles: changes outside the listing do not add files', () => {
  assert.deepEqual(explorerFiles(['a.ts'], [change('b.ts', 'M', 'unstaged')]), [
    { path: 'a.ts', statusLetter: undefined },
  ]);
});

test('explorerFiles: a staged new file modified again stays A', () => {
  assert.deepEqual(explorerFiles(['n.ts'], [change('n.ts', 'A', 'staged'), change('n.ts', 'M', 'unstaged')]), [
    { path: 'n.ts', statusLetter: 'A' },
  ]);
});

test('explorerFiles: untracked files are marked ?', () => {
  assert.deepEqual(explorerFiles(['new.ts', 'old.ts'], [change('new.ts', '?', 'untracked')]), [
    { path: 'new.ts', statusLetter: '?' },
    { path: 'old.ts', statusLetter: undefined },
  ]);
});

test('explorerFiles: a rename shows the new path only', () => {
  assert.deepEqual(explorerFiles(['src/new.ts'], [change('src/new.ts', 'R', 'staged', 'old.ts')]), [
    { path: 'src/new.ts', statusLetter: 'R' },
  ]);
});

test('folderStatusLetters: a folder takes the strongest statusLetter of its descendants, clean folders are absent', () => {
  const files = explorerFiles(
    ['docs/r.md', 'src/a/x.ts', 'src/b.ts', 'src/c.ts'],
    [change('src/a/x.ts', 'M', 'unstaged'), change('src/b.ts', 'A', 'staged'), change('src/c.ts', '?', 'untracked')],
  );
  assert.deepEqual(
    folderStatusLetters(files),
    new Map([
      ['src', 'A'],
      ['src/a', 'M'],
    ]),
  );
});

test('folderStatusLetters: a folder holding only deletions is clean', () => {
  const files = explorerFiles(['docs/r.md', 'src/b.ts'], [change('src/b.ts', 'D', 'unstaged')]);
  assert.deepEqual(folderStatusLetters(files), new Map());
});

test('agentRef: a file inside the workspace becomes an @ mention relative to it', () => {
  assert.equal(agentRef('/w', '/w/docs/tasks.md'), '@docs/tasks.md');
  assert.equal(agentRef('/w/', '/w/repo/a.ts'), '@repo/a.ts');
  assert.equal(agentRef('/w', '/w/my docs/a b.md'), '@"my docs/a b.md"');
});

test('agentRef: a file outside the workspace keeps its absolute path, quoted when needed', () => {
  assert.equal(agentRef('/w', '/wx/a.ts'), '/wx/a.ts');
  assert.equal(agentRef('', '/r/a.ts'), '/r/a.ts');
  assert.equal(agentRef('/w', '/r/$(x).ts'), "'/r/$(x).ts'");
  assert.equal(agentRef('/w', "/r/it's.md"), "'/r/it'\\''s.md'");
});

test('explorerFiles: the origin of a rename in the working tree is left out (git add -N)', () => {
  assert.deepEqual(explorerFiles(['a', 'keep'], [change('b', 'R', 'unstaged', 'a')]), [
    { path: 'keep', statusLetter: undefined },
  ]);
});

test('explorerFiles: the origin of a copy stays listed', () => {
  assert.deepEqual(explorerFiles(['a', 'b'], [change('b', 'C', 'unstaged', 'a')]), [
    { path: 'a', statusLetter: undefined },
    { path: 'b', statusLetter: 'C' },
  ]);
});
