import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allFiles, buildTree, childDirs } from '../shared/filetree';

const tree = (...paths: string[]) => buildTree(paths.map((path) => ({ path })));

test('childDirs: merges chains of single folders and sorts by name', () => {
  const root = tree('z/file', 'src/a/b/one', 'src/a/b/two', 'top');
  assert.deepEqual(
    childDirs(root).map((d) => d.name),
    ['src/a/b', 'z'],
  );
  assert.deepEqual(
    root.files.map((f) => f.path),
    ['top'],
  );
});

test('childDirs: a folder with its own files or several folders is not merged', () => {
  const [src] = childDirs(tree('src/own', 'src/a/x', 'src/b/y'));
  assert.equal(src.name, 'src');
  assert.deepEqual(
    childDirs(src.node).map((d) => d.name),
    ['a', 'b'],
  );
});

test('allFiles: lists every file below a folder', () => {
  const [src] = childDirs(tree('src/own', 'src/a/x', 'top'));
  assert.deepEqual(
    allFiles(src.node).map((f) => f.path),
    ['src/own', 'src/a/x'],
  );
});
