import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { PATH_DISPLAYS, pathCandidates } from '../../src/core/panel/pathfit';

// Few names with shared first letters, so that paths often look alike once shortened.
const name = fc.constantFrom('a', 'ab', 'ac', 'b', 'ba', '.a');
const path = fc.array(name, { minLength: 1, maxLength: 5 }).map((s) => s.join('/'));
const paths = fc.uniqueArray(path, { minLength: 2, maxLength: 5 });
const mode = fc.constantFrom(...PATH_DISPLAYS);

test('invariant: pathfit-different-paths-different-text: two different paths are never shown as the same text', () => {
  fc.assert(
    fc.property(paths, mode, (all, m) => {
      const seen = new Map<string, string>();
      for (const p of all) {
        for (const text of pathCandidates(p, all, m)) {
          assert.equal(seen.get(text) ?? p, p, `${text}: ${seen.get(text)} and ${p}`);
          seen.set(text, p);
        }
      }
    }),
    { numRuns: 2000 },
  );
});

test('invariant: pathfit-candidates-keep-full-path-and-last-name: every candidate starts from the full path and keeps the last name', () => {
  fc.assert(
    fc.property(path, paths, mode, (p, peers, m) => {
      const all = pathCandidates(p, peers, m);
      assert.equal(all[0], p);
      for (const text of all) assert.equal(text.split('/').at(-1), p.split('/').at(-1));
    }),
  );
});
