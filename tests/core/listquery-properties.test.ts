import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  bookmarksWithHits,
  filterBookmarked,
  matchesQuery,
  refineBookmarks,
  SORT_KEYS,
} from '../../src/core/panel/listquery';
import { bookmarkViews } from '../../src/core/repo/bookmarks';
import { hiddenStaged } from '../../src/core/repo/changes';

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

test('invariant: bookmark-filter-subset: filtering by bookmarks keeps a stable subset', () => {
  fc.assert(
    fc.property(files, bookmarks, (list, marks) => {
      const kept = filterBookmarked(list, marks);
      assert.deepEqual(
        kept,
        list.filter((f) => kept.includes(f)),
      );
      assert.deepEqual(filterBookmarked(kept, marks), kept);
    }),
  );
});

test('invariant: bookmark-filter-hidden-staged: hiddenStaged: the staged files shown and hidden make up the staged files', () => {
  const change = fc.record({
    path: file,
    changeGroup: fc.constantFrom('staged' as const, 'unstaged' as const),
    statusLetter: fc.constant('M'),
  });
  fc.assert(
    fc.property(fc.array(change, { maxLength: 8 }), bookmarks, (list, marks) => {
      const shown = filterBookmarked(list, marks);
      const staged = (l: typeof list) => l.filter((f) => f.changeGroup === 'staged').length;
      assert.equal(hiddenStaged(list, shown) + staged([...shown]), staged(list));
    }),
  );
});
