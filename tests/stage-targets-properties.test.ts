import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { ChangedFile } from '../src/protocol/protocol';

import { stageTargets } from '../src/core/repo/changes';

const path = fc.constantFrom('a', 'ab', 'a/b', 'a/c/d', 'ab/e', 'x/a/b');
const change: fc.Arbitrary<ChangedFile> = fc.record({
  path,
  statusLetter: fc.constantFrom('M', 'A', 'D', '?', 'U'),
  changeGroup: fc.constantFrom<ChangedFile['changeGroup']>('staged', 'unstaged', 'untracked', 'conflict'),
});
const target = fc.oneof(path, fc.constantFrom('a/', 'ab/', 'a/c/', 'x/'));

test('stageTargets: every change under the path that is not a conflict lands in exactly one list, nothing else', () => {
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
