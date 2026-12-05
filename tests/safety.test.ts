import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isInside, parseGitFile, parseTrustedDirs } from '../shared/safety';

test('isInside: same folder and children only', () => {
  assert.equal(isInside('/a/b', '/a/b'), true);
  assert.equal(isInside('/a/b/c', '/a/b/'), true);
  assert.equal(isInside('/a/bc', '/a/b'), false);
  assert.equal(isInside('/a', '/a/b'), false);
});

test('parseTrustedDirs: delimiter, new lines, ~ and relative paths', () => {
  assert.deepEqual(parseTrustedDirs('/a:~/b\n /c \nrel:', ':', '/home/u'), [
    '/a',
    '/home/u/b',
    '/c',
  ]);
  assert.deepEqual(parseTrustedDirs(undefined, ':', '/h'), []);
  assert.deepEqual(parseTrustedDirs('', ':', '/h'), []);
});

test('parseGitFile', () => {
  assert.equal(parseGitFile('gitdir: /p/.bare/worktrees/a\n'), '/p/.bare/worktrees/a');
  assert.equal(parseGitFile('gitdir: ../.git/worktrees/a'), '../.git/worktrees/a');
  assert.equal(parseGitFile('nonsense'), null);
});
