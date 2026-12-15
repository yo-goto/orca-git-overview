import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile } from '../../src/protocol/protocol';

import { stagedState, stageTargets } from '../../src/core/repo/changes';

const path = fc.constantFrom('a', 'ab', 'a/b', 'a/c/d', 'ab/e', 'x/a/b');
const change: fc.Arbitrary<ChangedFile> = fc.record({
  path,
  statusLetter: fc.constantFrom('M', 'A', 'D', '?', 'U'),
  changeGroup: fc.constantFrom<ChangedFile['changeGroup']>('staged', 'unstaged', 'untracked', 'conflict'),
});
const target = fc.oneof(path, fc.constantFrom('a/', 'ab/', 'a/c/', 'x/'));

test('invariant: stage-targets-each-change-in-one-list: stageTargets: every change under the path that is not a conflict lands in exactly one list, nothing else', () => {
  fc.assert(
    fc.property(fc.array(change), target, (changes, under) => {
      const { stage, unstage } = stageTargets(changes, under);
      const inside = (p: string): boolean => (under.endsWith('/') ? p.startsWith(under) : p === under);
      for (const c of changes) {
        const due = inside(c.path) && c.changeGroup !== 'conflict';
        assert.equal(stage.includes(c), due && c.changeGroup !== 'staged');
        assert.equal(unstage.includes(c), due && c.changeGroup === 'staged');
      }
      assert.ok([...stage, ...unstage].every((c) => changes.includes(c)));
    }),
  );
});

test('invariant: staged-state-matches-file-buttons: stagedState: agrees with what the buttons of the file can do', () => {
  fc.assert(
    fc.property(fc.array(change), path, (changes, file) => {
      // git reports a conflicted path as that only
      fc.pre(!changes.some((c) => c.path === file && c.changeGroup === 'conflict'));
      const { stage, unstage } = stageTargets(changes, file);
      const expected = unstage.length === 0 ? undefined : stage.length === 0 ? 'all' : 'some';
      assert.equal(stagedState(changes, file), expected);
    }),
  );
});
