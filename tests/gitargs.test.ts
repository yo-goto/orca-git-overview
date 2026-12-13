import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { test } from 'node:test';

import { commitDiffArgs, discardArgs, isHash, isRelPath, MAX_FILES, stageArgs } from '../core/git/args';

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

test('discardArgs: an unknown group is reported before the paths', () => {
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
