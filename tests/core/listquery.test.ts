import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  DEFAULT_SORTS,
  filterDirs,
  filterFiles,
  matchesQuery,
  parseSorts,
  bookmarksWithHits,
  filterBookmarked,
  refineBookmarks,
  sortFiles,
} from '../../src/core/panel/listquery';
import { type BookmarkView } from '../../src/core/repo/bookmarks';

const file = (path: string, statusLetter?: string) => ({ path, statusLetter });
const paths = (list: readonly { path: string }[]): string[] => list.map((f) => f.path);

test('matchesQuery: matches any part of the path, ignoring case', () => {
  assert.equal(matchesQuery('src/Auth/refresh.ts', 'auth'), true);
  assert.equal(matchesQuery('src/auth/refresh.ts', 'FRESH'), true);
  assert.equal(matchesQuery('src/auth/refresh.ts', 'login'), false);
});

test('matchesQuery: every space-separated word must match', () => {
  assert.equal(matchesQuery('src/auth/refresh.ts', 'auth  ts'), true);
  assert.equal(matchesQuery('src/auth/refresh.ts', 'auth login'), false);
});

test('filterFiles: a blank query keeps every file', () => {
  const files = [file('a.ts'), file('b.md')];
  assert.equal(filterFiles(files, '  '), files);
  assert.deepEqual(paths(filterFiles(files, '.md')), ['b.md']);
});

test('filterDirs: keeps the folders whose path matches', () => {
  assert.deepEqual(filterDirs(['assets/', 'src/old/'], 'OLD'), ['src/old/']);
  assert.deepEqual(filterDirs(['assets/'], ' '), ['assets/']);
});

const files = [
  file('src/b.ts', 'M'),
  file('README.md'),
  file('docs/a.md', '?'),
  file('src/z/a.ts', 'U'),
  file('Makefile', 'D'),
];

test('sortFiles: by path', () => {
  assert.deepEqual(paths(sortFiles(files, 'path')), ['docs/a.md', 'Makefile', 'README.md', 'src/b.ts', 'src/z/a.ts']);
});

test('sortFiles: by file name, then path', () => {
  assert.deepEqual(paths(sortFiles(files, 'name')), ['docs/a.md', 'src/z/a.ts', 'src/b.ts', 'Makefile', 'README.md']);
});

test('sortFiles: by extension, files without one first', () => {
  assert.deepEqual(paths(sortFiles(files, 'ext')), ['Makefile', 'docs/a.md', 'README.md', 'src/z/a.ts', 'src/b.ts']);
});

test('sortFiles: by status, conflicts first and unchanged files last', () => {
  assert.deepEqual(paths(sortFiles(files, 'status')), ['src/z/a.ts', 'Makefile', 'docs/a.md', 'src/b.ts', 'README.md']);
});

test('sortFiles: does not change the given list', () => {
  const list = [file('b'), file('a')];
  sortFiles(list, 'path');
  assert.deepEqual(paths(list), ['b', 'a']);
});

test('parseSorts: keeps known keys per tab and falls back for the rest', () => {
  assert.deepEqual(parseSorts({ changes: 'status', explorer: 'size', graph: 'name' }), {
    ...DEFAULT_SORTS,
    changes: 'status',
  });
  assert.deepEqual(parseSorts('name'), DEFAULT_SORTS);
  assert.deepEqual(parseSorts(null), DEFAULT_SORTS);
});

const view = (
  path: string,
  list: { path: string; statusLetter: string | undefined }[],
  statusLetter?: string,
): BookmarkView => ({
  path,
  dir: path.endsWith('/'),
  missing: list.length === 0,
  statusLetter,
  files: list,
});

const views = [
  view('src/', [file('src/z.ts', 'M'), file('src/a.md')], 'M'),
  view('README.md', [file('README.md')]),
  view('gone.ts', []),
  view('docs/', [file('docs/b.md', '?')], '?'),
];

test('refineBookmarks: without a query keeps every bookmark and sorts bookmarks and their files', () => {
  const out = refineBookmarks(views, '', 'name');
  assert.deepEqual(paths(out), ['docs/', 'gone.ts', 'README.md', 'src/']);
  assert.deepEqual(paths(out[3]!.files), ['src/a.md', 'src/z.ts']);
});

test('refineBookmarks: a query keeps matching files and drops bookmarks with nothing left', () => {
  const out = refineBookmarks(views, '.md', 'path');
  assert.deepEqual(paths(out), ['docs/', 'README.md', 'src/']);
  assert.deepEqual(paths(out[2]!.files), ['src/a.md']);
});

test('refineBookmarks: a missing bookmark stays only when its path matches', () => {
  assert.deepEqual(paths(refineBookmarks(views, 'gone', 'path')), ['gone.ts']);
});

test('refineBookmarks: by status puts changed bookmarks first', () => {
  assert.deepEqual(paths(refineBookmarks(views, '', 'status')), ['docs/', 'src/', 'gone.ts', 'README.md']);
});

test('bookmarksWithHits: keeps the files found and the bookmarks holding one', () => {
  const out = bookmarksWithHits(views, new Set(['src/z.ts', 'README.md', 'other.ts']), 'path');
  assert.deepEqual(paths(out), ['README.md', 'src/']);
  assert.deepEqual(paths(out[1]!.files), ['src/z.ts']);
  assert.deepEqual(bookmarksWithHits(views, new Set(), 'path'), []);
});

test('listquery: keeps changes that are bookmarked or under a bookmarked folder', () => {
  const list = ['a.ts', 'src/a.ts', 'src/auth/x.ts', 'src/authx.ts', 'lib/b.ts', 'lib/b.ts.bak'].map((p) => file(p));
  assert.deepEqual(paths(filterBookmarked(list, ['lib/b.ts', 'src/auth/'])), ['src/auth/x.ts', 'lib/b.ts']);
  assert.deepEqual(paths(filterBookmarked(list, [])), []);
});
