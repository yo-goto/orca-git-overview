import assert from 'node:assert/strict';
import { test } from 'vitest';

import { allFiles, buildTree, childDirs, emptyDirs, subtree } from '../../src/core/repo/filetree';

const tree = (...paths: string[]) => buildTree(paths.map((path) => ({ path })));

test('childDirs: a chain of single folders is one level each', () => {
  const root = tree('z/file', 'src/a/b/one', 'src/a/b/two', 'top');
  const names = (node: typeof root) => childDirs(node).map((d) => d.name);
  assert.deepEqual(names(root), ['src', 'z']);
  const [src] = childDirs(root);
  assert.deepEqual(names(src!), ['a']);
  const [a] = childDirs(src!);
  assert.deepEqual(names(a!), ['b']);
  assert.deepEqual(
    root.files.map((f) => f.path),
    ['top'],
  );
});

test('childDirs: folders in one folder are sorted by name', () => {
  const [src] = childDirs(tree('src/own', 'src/a/x', 'src/b/y'));
  assert.equal(src!.name, 'src');
  assert.deepEqual(
    childDirs(src!).map((d) => d.name),
    ['a', 'b'],
  );
});

test('allFiles: lists every file below a folder', () => {
  const [src] = childDirs(tree('src/own', 'src/a/x', 'top'));
  assert.deepEqual(
    allFiles(src!).map((f) => f.path),
    ['src/own', 'src/a/x'],
  );
});

test('subtree: gives the content of a folder, without the folders above it', () => {
  const node = subtree([{ path: 'src/a/one' }, { path: 'src/a/b/two' }], 'src/a/');
  assert.deepEqual(
    node.files.map((f) => f.path),
    ['src/a/one'],
  );
  assert.deepEqual(
    childDirs(node).map((d) => d.name),
    ['b'],
  );
});

test('subtree: a folder with no files left is empty', () => {
  assert.deepEqual(allFiles(subtree([], 'src/a/')), []);
});

test('buildTree: adds empty folders, a level for each like any other', () => {
  const root = buildTree([{ path: 'src/a.ts' }], ['empty/', 'src/new/', 'deep/er/']);
  assert.deepEqual(
    childDirs(root).map((d) => d.name),
    ['deep', 'empty', 'src'],
  );
  const src = childDirs(root).find((d) => d.name === 'src')!;
  assert.deepEqual(
    childDirs(src).map((d) => d.name),
    ['new'],
  );
  assert.deepEqual(allFiles(root), [{ path: 'src/a.ts' }]);
});

test('emptyDirs: keeps the untracked folders that hold no listed file', () => {
  assert.deepEqual(emptyDirs(['empty/', 'fresh/', 'note.md', 'fresher/'], ['a.txt', 'fresh/x.ts', 'note.md']), [
    'empty/',
    'fresher/',
  ]);
});

test('subtree: includes the empty folders inside the folder', () => {
  const node = subtree([{ path: 'src/a/one' }], 'src/', ['src/b/', 'other/']);
  assert.deepEqual([...node.dirs.keys()].sort(), ['a', 'b']);
});
