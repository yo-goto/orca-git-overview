import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { bookmarksWithHits, matchesQuery, refineBookmarks, SORT_KEYS } from '../../src/core/panel/listquery';
import { bookmarkViews } from '../../src/core/repo/bookmarks';

const name = fc.constantFrom('a', 'b', 'ab', 'x.md');
const file = fc.array(name, { minLength: 1, maxLength: 3 }).map((p) => p.join('/'));
const dir = fc.array(name, { minLength: 1, maxLength: 2 }).map((p) => `${p.join('/')}/`);
const files = fc
  .uniqueArray(file, { maxLength: 8 })
  .chain((paths) =>
    fc.tuple(
      ...paths.map((path) => fc.constantFrom(undefined, 'M', '?').map((statusLetter) => ({ path, statusLetter }))),
    ),
  );
const bookmarks = fc.uniqueArray(fc.oneof(file, dir), { maxLength: 5 });

test('invariant: listquery-path-search-equals-content-search: bookmarksWithHits: the path search is the content search that finds the paths matching the query', () => {
  fc.assert(
    fc.property(
      files,
      bookmarks,
      fc.constantFrom('a', 'b', 'md', 'a b'),
      fc.constantFrom(...SORT_KEYS),
      (list, marks, query, key) => {
        const views = bookmarkViews(marks, { files: list }, false);
        const hits = new Set([...list.map((f) => f.path), ...marks].filter((p) => matchesQuery(p, query)));
        assert.deepEqual(bookmarksWithHits(views, hits, key), refineBookmarks(views, query, key));
      },
    ),
  );
});

test('invariant: listquery-hits-only-found-files: bookmarksWithHits: keeps only files found, and every bookmark it keeps holds or is one', () => {
  fc.assert(
    fc.property(files, bookmarks, fc.uniqueArray(file), (list, marks, found) => {
      const hits = new Set(found);
      for (const b of bookmarksWithHits(bookmarkViews(marks, { files: list }, false), hits, 'path')) {
        assert.ok(b.files.every((f) => hits.has(f.path)));
        assert.ok(b.dir ? b.files.length > 0 : hits.has(b.path));
      }
    }),
  );
});
