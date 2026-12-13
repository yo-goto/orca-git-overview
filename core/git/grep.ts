import { err, ok, type Result } from '../result';

import { isRelPath, MAX_FILES } from './args';
import type { GitArg, GrepPattern, RelPath } from './types';

export const MIN_QUERY = 2;
export const MAX_HITS_PER_FILE = 20;
export const MAX_HITS = 1000;
export const MAX_HIT_TEXT = 200;
const BEFORE_MATCH = 40;

export type Hit = {
  readonly line: number;
  readonly text: string;
  readonly cutStart: boolean;
  readonly cutEnd: boolean;
};

export type HitFile = {
  readonly path: string;
  readonly hits: readonly Hit[];
};

export type GrepResult = {
  readonly files: readonly HitFile[];
  readonly truncated: boolean;
};

export type GrepError = 'invalid-query' | 'invalid-path';

export type Range = {
  readonly start: number;
  readonly end: number;
};

export type Segment = {
  readonly text: string;
  readonly hit: boolean;
};

export const searchTerms = (query: string): readonly string[] => query.split(/\s+/).filter(Boolean);

export const isSearchable = (query: string): boolean => searchTerms(query).join(' ').length >= MIN_QUERY;

const isGrepPattern = (word: string): word is GrepPattern => word !== '' && !/[\0\n]/.test(word);

const scope = (paths: unknown, isAbsolute: (p: string) => boolean): Result<readonly RelPath[], GrepError> => {
  if (paths === undefined) return ok([]);
  return Array.isArray(paths) &&
    paths.length > 0 &&
    paths.length <= MAX_FILES &&
    paths.every((p) => isRelPath(p, isAbsolute))
    ? ok(paths.filter((p): p is RelPath => isRelPath(p, isAbsolute)))
    : err('invalid-path');
};

/**
 * `git grep` for the files holding every word of `query` (case ignored, no pattern syntax),
 * tracked or untracked but not ignored, optionally only under `paths`.
 */
export const grepArgs = (
  query: unknown,
  paths: unknown,
  isAbsolute: (p: string) => boolean,
): Result<readonly GitArg[], GrepError> => {
  const words = typeof query === 'string' ? searchTerms(query) : [];
  if (typeof query !== 'string' || !isSearchable(query) || !words.every(isGrepPattern)) return err('invalid-query');
  const under = scope(paths, isAbsolute);
  if (!under.ok) return under;
  return ok([
    '--literal-pathspecs',
    'grep',
    '-z',
    '-I',
    '-i',
    '-F',
    '-n',
    // Pinned against grep.column and grep.fullName in the user's config: they change the output.
    '--no-column',
    '--full-name',
    '--no-color',
    '--no-textconv',
    '--untracked',
    '--exclude-standard',
    `--max-count=${MAX_HITS_PER_FILE}`,
    '--all-match',
    ...words.filter(isGrepPattern).flatMap((w): readonly GitArg[] => ['-e', w]),
    '--',
    ...under.value,
  ]);
};

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const merge = (ranges: readonly Range[], r: Range): readonly Range[] => {
  const last = ranges.at(-1);
  return last && r.start <= last.end
    ? [...ranges.slice(0, -1), { start: last.start, end: Math.max(last.end, r.end) }]
    : [...ranges, r];
};

/** Where the words occur in `text`, case ignored: sorted, overlaps merged. */
export const matchRanges = (text: string, terms: readonly string[]): readonly Range[] => {
  const found = terms.filter(Boolean).flatMap((term) =>
    [...text.matchAll(new RegExp(escapeRegExp(term), 'giu'))].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
    })),
  );
  return [...found].sort((a, b) => a.start - b.start || b.end - a.end).reduce(merge, []);
};

export const segments = (text: string, ranges: readonly Range[]): readonly Segment[] => {
  const ends = ranges.flatMap((r) => [r.start, r.end]);
  return [0, ...ends]
    .map((from, i) => ({ text: text.slice(from, [...ends, text.length][i]), hit: i % 2 === 1 }))
    .filter((s) => s.text !== '');
};

const isLowSurrogate = (text: string, i: number): boolean => /[\uDC00-\uDFFF]/.test(text.charAt(i));

/** A long line cut around its first match, never through a surrogate pair. */
export const clipLine = (line: string, terms: readonly string[]): Omit<Hit, 'line'> => {
  const text = line.trim();
  if (text.length <= MAX_HIT_TEXT) return { text, cutStart: false, cutEnd: false };
  const first = matchRanges(text, terms)[0]?.start ?? 0;
  const from = Math.max(0, first - BEFORE_MATCH);
  const start = isLowSurrogate(text, from) ? from + 1 : from;
  const to = Math.min(text.length, start + MAX_HIT_TEXT);
  const end = isLowSurrogate(text, to) ? to - 1 : to;
  return { text: text.slice(start, end), cutStart: start > 0, cutEnd: end < text.length };
};

// `-z` without `--column`: path NUL line NUL text LF. The path may hold LF, the text may not.
const RECORD = /([^\0]*)\0(\d+)\0([^\n]*)\n/gy;

const addHit = (files: readonly HitFile[], path: string, hit: Hit): readonly HitFile[] => {
  const last = files.at(-1);
  return last?.path === path
    ? [...files.slice(0, -1), { path, hits: [...last.hits, hit] }]
    : [...files, { path, hits: [hit] }];
};

/**
 * Reads the output of `grepArgs`. `cut` says git was stopped before the end (full buffer):
 * the record it was writing is dropped.
 */
export const parseGrep = (out: string, terms: readonly string[], cut: boolean): GrepResult => {
  const records = [...out.matchAll(RECORD)];
  const files = records
    .slice(0, MAX_HITS)
    .reduce<readonly HitFile[]>(
      (acc, [, path = '', line = '', text = '']) => addHit(acc, path, { line: Number(line), ...clipLine(text, terms) }),
      [],
    );
  return { files, truncated: cut || records.length > MAX_HITS };
};
