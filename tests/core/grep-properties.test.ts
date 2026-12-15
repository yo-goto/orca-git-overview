import fc from 'fast-check';
import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { test } from 'vitest';

import type { HitFile } from '../../src/protocol/protocol';

import {
  clipLine,
  grepArgs,
  matchRanges,
  MAX_HIT_TEXT,
  MAX_HITS,
  parseGrep,
  searchTerms,
  segments,
} from '../../src/core/git/grep';

const RISKY = ['-O', '--open-files-in-pager', '--no-index', '--textconv', '--recurse-submodules', '-f'];

test('invariant: grep-words-only-as-e-values: grepArgs: every word reaches git only as the value of -e, never as an option or a path', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'grapheme', maxLength: 30 }), (query) => {
      const r = grepArgs(query, undefined, isAbsolute);
      if (!r.ok) return;
      const args = r.value;
      const sep = args.indexOf('--');
      assert.equal(sep, args.length - 1, 'no path after --');
      const words = args.flatMap((a, i) => (args[i - 1] === '-e' && i < sep ? [a] : []));
      assert.deepEqual(words, searchTerms(query));
      const options = args.slice(0, sep).filter((a, i) => a !== '-e' && args[i - 1] !== '-e');
      assert.ok(options.every((a) => !RISKY.includes(a)));
    }),
  );
});

test('invariant: grep-paths-after-double-dash: grepArgs: the paths are passed after --, unchanged', () => {
  const part = fc.stringMatching(/^[\w .-]{1,6}$/).filter((p) => p !== '..' && p !== '.');
  const path = fc.array(part, { minLength: 1, maxLength: 3 }).map((p) => p.join('/'));
  fc.assert(
    fc.property(fc.array(path, { minLength: 1, maxLength: 5 }), (paths) => {
      const r = grepArgs('needle', paths, isAbsolute);
      assert.ok(r.ok);
      assert.deepEqual(r.value.slice(r.value.indexOf('--') + 1), paths);
    }),
  );
});

// What git writes for these files with `-z -n --no-column`.
const serialize = (files: readonly HitFile[]): string =>
  files.flatMap((f) => f.hits.map((h) => `${f.path}\0${h.line}\0${h.text}\n`)).join('');

const hitText = fc
  .string({ unit: 'grapheme', maxLength: 40 })
  .map((s) => s.replace(/[\n\0]/g, '').trim())
  .filter((s) => s.length <= MAX_HIT_TEXT);
const hitFiles = fc
  .uniqueArray(
    fc.string({ unit: 'grapheme', minLength: 1, maxLength: 8 }).filter((p) => !p.includes('\0')),
    { maxLength: 6 },
  )
  .chain((paths) =>
    fc.tuple(
      ...paths.map((path) =>
        fc.array(fc.tuple(fc.integer({ min: 1, max: 1e6 }), hitText), { minLength: 1, maxLength: 4 }).map((hits) => ({
          path,
          hits: hits.map(([line, text]) => ({ line, text, cutStart: false, cutEnd: false })),
        })),
      ),
    ),
  );

test('invariant: grep-parse-reads-back-git-output: parseGrep: reads back what git writes', () => {
  fc.assert(
    fc.property(hitFiles, (files) => {
      assert.deepEqual(parseGrep(serialize(files), [], false), { files, truncated: false });
    }),
  );
});

test('invariant: grep-parse-truncated-output-keeps-whole-lines: parseGrep: output stopped anywhere gives the lines written whole, in order', () => {
  const lines = (files: readonly HitFile[]) => files.flatMap((f) => f.hits.map((h) => [f.path, h.line, h.text]));
  fc.assert(
    fc.property(hitFiles, fc.nat(), (files, at) => {
      const out = serialize(files);
      const part = parseGrep(out.slice(0, at % (out.length + 1)), [], true);
      assert.equal(part.truncated, true);
      const all = lines(files);
      assert.deepEqual(lines(part.files), all.slice(0, lines(part.files).length));
      assert.ok(part.files.flatMap((f) => f.hits).length <= MAX_HITS);
    }),
  );
});

const ascii = (max: number) => fc.stringMatching(new RegExp(`^[a-cA-C .]{0,${max}}$`));
const word = fc.stringMatching(/^[a-cA-C.]{1,3}$/);

test('invariant: grep-match-ranges-cover-all-occurrences: matchRanges: sorted, apart, inside the text, and covering every occurrence of every word', () => {
  fc.assert(
    fc.property(ascii(30), fc.array(word, { minLength: 1, maxLength: 3 }), (text, terms) => {
      const ranges = matchRanges(text, terms);
      for (const [i, r] of ranges.entries()) {
        assert.ok(r.start < r.end && r.end <= text.length);
        if (i > 0) assert.ok(r.start > (ranges[i - 1]?.end ?? -1));
      }
      const lower = text.toLowerCase();
      for (const term of terms)
        for (let i = lower.indexOf(term.toLowerCase()); i >= 0; i = lower.indexOf(term.toLowerCase(), i + 1))
          assert.ok(
            ranges.some((r) => r.start <= i && i + term.length <= r.end),
            `${term} at ${i}`,
          );
      for (const r of ranges) assert.ok(terms.some((t) => lower.slice(r.start, r.end).includes(t.toLowerCase())));
    }),
  );
});

test('invariant: grep-segments-reassemble-line: segments: put together give the line, and the matched parts are the ranges', () => {
  fc.assert(
    fc.property(ascii(30), fc.array(word, { maxLength: 3 }), (text, terms) => {
      const ranges = matchRanges(text, terms);
      const parts = segments(text, ranges);
      assert.equal(parts.map((p) => p.text).join(''), text);
      assert.deepEqual(
        parts.filter((p) => p.hit).map((p) => p.text),
        ranges.map((r) => text.slice(r.start, r.end)),
      );
    }),
  );
});

test('invariant: grep-clip-line-keeps-first-match: clipLine: a piece of the line, short enough, holding the first match', () => {
  fc.assert(
    fc.property(ascii(600), word, (line, term) => {
      const hit = clipLine(line, [term]);
      const text = line.trim();
      assert.ok(hit.text.length <= MAX_HIT_TEXT);
      assert.ok(text.includes(hit.text));
      assert.equal(hit.cutStart || hit.cutEnd, text.length > MAX_HIT_TEXT);
      if (text.toLowerCase().includes(term.toLowerCase()))
        assert.ok(hit.text.toLowerCase().includes(term.toLowerCase()));
    }),
  );
});
