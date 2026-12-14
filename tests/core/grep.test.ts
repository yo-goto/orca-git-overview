import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { test } from 'vitest';

import {
  clipLine,
  grepArgs,
  isSearchable,
  matchRanges,
  MAX_HIT_TEXT,
  MAX_HITS,
  parseGrep,
  segments,
} from '../../src/core/git/grep';

const FIXED = [
  '--literal-pathspecs',
  'grep',
  '-z',
  '-I',
  '-i',
  '-F',
  '-n',
  '--no-column',
  '--full-name',
  '--no-color',
  '--no-textconv',
  '--untracked',
  '--exclude-standard',
  '--max-count=20',
  '--all-match',
];

test('grepArgs: every word is a fixed string after -e, also one that looks like an option', () => {
  assert.deepEqual(grepArgs('needle  -rf', undefined, isAbsolute), {
    ok: true,
    value: [...FIXED, '-e', 'needle', '-e', '-rf', '--'],
  });
});

test('grepArgs: limits the search to the given paths, which must stay in the repository', () => {
  assert.deepEqual(grepArgs('x y', ['src/', 'README.md'], isAbsolute), {
    ok: true,
    value: [...FIXED, '-e', 'x', '-e', 'y', '--', 'src/', 'README.md'],
  });
  assert.deepEqual(grepArgs('needle', ['../out'], isAbsolute), { ok: false, error: 'invalid-path' });
  assert.deepEqual(grepArgs('needle', ['/etc'], isAbsolute), { ok: false, error: 'invalid-path' });
  assert.deepEqual(grepArgs('needle', [], isAbsolute), { ok: false, error: 'invalid-path' });
  assert.deepEqual(grepArgs('needle', 'src/', isAbsolute), { ok: false, error: 'invalid-path' });
});

test('grepArgs: refuses a query shorter than two characters, or one git cannot take', () => {
  for (const q of ['', ' ', 'a', ' a ', 'a\0b', 42])
    assert.deepEqual(grepArgs(q, undefined, isAbsolute), { ok: false, error: 'invalid-query' }, String(q));
  assert.equal(isSearchable('ab'), true);
  assert.equal(isSearchable('a b'), true);
  assert.equal(isSearchable(' a '), false);
});

test('parseGrep: groups the lines by file, a file name may hold a line feed', () => {
  const out = 'src/a.ts\x0012\x00  const needle = 1;\nsrc/a.ts\x0030\x00needle()\nb\nc.md\x001\x00# Needle\n';
  assert.deepEqual(parseGrep(out, ['needle'], false), {
    files: [
      {
        path: 'src/a.ts',
        hits: [
          { line: 12, text: 'const needle = 1;', cutStart: false, cutEnd: false },
          { line: 30, text: 'needle()', cutStart: false, cutEnd: false },
        ],
      },
      { path: 'b\nc.md', hits: [{ line: 1, text: '# Needle', cutStart: false, cutEnd: false }] },
    ],
    truncated: false,
  });
  assert.deepEqual(parseGrep('', ['needle'], false), { files: [], truncated: false });
});

test('parseGrep: drops the record git was writing when it was stopped', () => {
  const out = 'a\x001\x00needle\nb\x002\x00need';
  assert.deepEqual(parseGrep(out, ['needle'], true), {
    files: [{ path: 'a', hits: [{ line: 1, text: 'needle', cutStart: false, cutEnd: false }] }],
    truncated: true,
  });
});

test('parseGrep: keeps the first MAX_HITS lines and says the rest is missing', () => {
  const out = Array.from({ length: MAX_HITS + 1 }, (_, i) => `f${i}\x001\x00x\n`).join('');
  const result = parseGrep(out, ['x'], false);
  assert.equal(result.files.length, MAX_HITS);
  assert.equal(result.truncated, true);
});

test('matchRanges: finds every occurrence, case ignored, words taken literally', () => {
  assert.deepEqual(matchRanges('Foo foo FOO', ['foo']), [
    { start: 0, end: 3 },
    { start: 4, end: 7 },
    { start: 8, end: 11 },
  ]);
  assert.deepEqual(matchRanges('a.b axb', ['.']), [{ start: 1, end: 2 }]);
  assert.deepEqual(matchRanges('abcd', ['ab', 'bc']), [{ start: 0, end: 3 }]);
  assert.deepEqual(matchRanges('a...b', ['..']), [{ start: 1, end: 4 }]);
  assert.deepEqual(matchRanges('日本語の検索', ['検索']), [{ start: 4, end: 6 }]);
  assert.deepEqual(matchRanges('none', ['x']), []);
});

test('segments: splits a line into plain and matched parts', () => {
  assert.deepEqual(segments('a needle b', [{ start: 2, end: 8 }]), [
    { text: 'a ', hit: false },
    { text: 'needle', hit: true },
    { text: ' b', hit: false },
  ]);
  assert.deepEqual(segments('needle', [{ start: 0, end: 6 }]), [{ text: 'needle', hit: true }]);
  assert.deepEqual(segments('plain', []), [{ text: 'plain', hit: false }]);
});

test('clipLine: cuts a long line around its first match', () => {
  const line = `${'a'.repeat(500)}needle${'b'.repeat(500)}`;
  const hit = clipLine(line, ['needle']);
  assert.ok(hit.text.includes('needle'));
  assert.ok(hit.text.length <= MAX_HIT_TEXT);
  assert.equal(hit.cutStart, true);
  assert.equal(hit.cutEnd, true);
  assert.deepEqual(clipLine('\t  short  ', ['short']), { text: 'short', cutStart: false, cutEnd: false });
});

test('clipLine: never cuts through a character outside the BMP', () => {
  const line = '😀'.repeat(300);
  const { text } = clipLine(line, ['x']);
  assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(text), 'no lone surrogate at either end');
});
