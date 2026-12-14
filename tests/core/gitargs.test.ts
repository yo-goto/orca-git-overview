import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { test } from 'vitest';

import {
  commitDiffArgs,
  diffArgs,
  discardArgs,
  isHash,
  isRelPath,
  MAX_FILES,
  stageArgs,
} from '../../src/core/git/args';

import { commitDiffArgs as workerCommitDiffArgs } from '../../src/worker/args';

test('stageArgs: returns the arguments or the reason, without throwing', () => {
  assert.deepEqual(stageArgs('stage', ['a b.txt'], isAbsolute), {
    ok: true,
    value: ['--literal-pathspecs', 'add', '--', 'a b.txt'],
  });
  assert.deepEqual(stageArgs('stage', ['../x'], isAbsolute), { ok: false, error: 'invalid-path' });
  assert.deepEqual(stageArgs('stage', [], isAbsolute), { ok: false, error: 'invalid-path' });
  assert.deepEqual(stageArgs('rm', ['a'], isAbsolute), { ok: false, error: 'invalid-operation' });
  assert.deepEqual(
    stageArgs(
      'stage',
      Array.from({ length: MAX_FILES + 1 }, () => 'a'),
      isAbsolute,
    ).ok,
    false,
  );
});

test('discardArgs: an unknown change group is reported before the paths', () => {
  assert.deepEqual(discardArgs('staged', ['/abs'], isAbsolute), { ok: false, error: 'invalid-operation' });
  assert.deepEqual(discardArgs('untracked', ['/abs'], isAbsolute), { ok: false, error: 'invalid-path' });
});

test('isRelPath: uses the given notion of an absolute path', () => {
  assert.equal(
    isRelPath('C:x', () => false),
    true,
  );
  assert.equal(
    isRelPath('C:x', (p) => /^[A-Za-z]:/.test(p)),
    false,
  );
  assert.equal(
    isRelPath('a\0b', () => false),
    false,
  );
  assert.equal(
    isRelPath(3, () => false),
    false,
  );
});

test('isHash and commitDiffArgs: a rename shows both paths after the hash', () => {
  assert.equal(isHash('abc1'), true);
  assert.equal(isHash('-x'), false);
  const [hash, newer, old, same] = ['abc1', 'new', 'old', 'same'];
  const isRel = (p: unknown) => isRelPath(p, isAbsolute);
  assert.ok(isHash(hash) && isRel(newer) && isRel(old) && isRel(same));
  assert.deepEqual(commitDiffArgs(hash, newer, old).slice(-4), ['abc1', '--', 'old', 'new']);
  assert.deepEqual(commitDiffArgs(hash, same, same).slice(-3), ['abc1', '--', 'same']);
});

test('isHash: uppercase and mixed-case hexadecimal hashes are accepted', () => {
  for (const hash of ['ABCD', 'aBcD1234', 'ABCDEF'.repeat(10)]) assert.equal(isHash(hash), true);
});

// External diff and textconv programs come from the repo's config, so every diff must disable them.
test('diffArgs: full context without external programs, compared by change group', () => {
  const safe = ['diff', '--no-ext-diff', '--no-textconv'];
  const tracked = [...safe, '--ignore-submodules=all'];
  const file = 'f';
  assert.ok(isRelPath(file, isAbsolute));
  const againstEmpty = [...safe, '--no-index', '-U1000000', '--', '/dev/null', 'f'];
  assert.deepEqual(diffArgs(file, 'staged'), [...tracked, '--cached', '-U1000000', '--', 'f']);
  assert.deepEqual(diffArgs(file, 'unstaged'), [...tracked, '-U1000000', '--', 'f']);
  assert.deepEqual(diffArgs(file, 'untracked'), againstEmpty);
  assert.deepEqual(diffArgs(file, 'conflict'), againstEmpty);
});

test('commitDiffArgs: one commit against its first parent, without external programs', () => {
  const options = [
    'show',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=all',
    '-m',
    '--first-parent',
    '--format=',
    '-M',
    '-U1000000',
  ];
  const [hash, file] = ['abc1', 'f'];
  assert.ok(isHash(hash) && isRelPath(file, isAbsolute));
  assert.deepEqual(commitDiffArgs(hash, file), [...options, 'abc1', '--', 'f']);
  // An empty origFile is dropped by the worker, before it reaches the checked types.
  assert.deepEqual(workerCommitDiffArgs('abc1', 'f', ''), [...options, 'abc1', '--', 'f']);
});

test('stageArgs: exactly MAX_FILES files are accepted', () => {
  const files = Array.from({ length: MAX_FILES }, () => 'a');
  assert.equal(stageArgs('stage', files, isAbsolute).ok, true);
});
