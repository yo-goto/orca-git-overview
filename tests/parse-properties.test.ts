import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ChangedFile, FileCommit, FileEntry } from '../protocol/protocol';

import {
  capDiff,
  gitErrorLine,
  MAX_DIFF,
  parseFileLog,
  parseFiles,
  parseNameStatus,
  parseStatus,
} from '../core/git/parse';

import { gitPath } from './git-quote';

const without = (chars: readonly string[]) => (s: string) => chars.every((c) => !s.includes(c));

// A file name: anything but NUL and `/`, with the characters git quotes or that split fields
const fileName = fc.oneof(
  fc.constantFrom('sp ace', ' ', ' lead', 'a\tb', 'a\nb', 'a\rb', '"q"', 'back\\slash', 'ファイル', '-rf', '#x', '? y'),
  fc.string({ unit: 'binary', minLength: 1, maxLength: 6 }).filter(without(['\0', '/'])),
);
const path = fc.array(fileName, { minLength: 1, maxLength: 3 }).map((s) => s.join('/'));

// Ref names follow git check-ref-format: no space, control characters, `~^:?*[\` or `..`
const refPart = fc.oneof(
  fc.constantFrom('main', 'HEAD', 'ブランチ', 'v1.0', 'a-b_c'),
  fc.stringMatching(/^[\w-]{1,8}$/),
);
// `HEAD` alone is not a valid branch name
const branchName = fc
  .array(refPart, { minLength: 1, maxLength: 3 })
  .map((s) => s.join('/'))
  .filter((b) => b !== 'HEAD');
const hex = (n: number) => fc.stringMatching(new RegExp(`^[0-9a-f]{${n}}$`));
const unixTime = fc.integer({ min: 0, max: 4_000_000_000 });
const author = fc.string({ unit: 'binary', maxLength: 10 }).filter(without(['\t', '\n', '\0', '\x01']));
const subject = fc.oneof(
  fc.constantFrom('a\tb', '\t', 'fix: x\ty'),
  fc.string({ unit: 'binary', maxLength: 12 }).filter(without(['\n', '\0', '\x01'])),
);

const STATE = ['M', 'T', 'A', 'D', 'R', 'C', '.'];
const xy = fc.tuple(fc.constantFrom(...STATE), fc.constantFrom(...STATE)).filter(([x, y]) => x !== '.' || y !== '.');

// `git status --porcelain=v2`
// oxfmt-ignore
type StatusEntry =
  | { readonly kind: '1'; readonly xy: readonly [string, string]; readonly path: string }
  | { readonly kind: '2'; readonly xy: readonly [string, string]; readonly path: string; readonly orig: string }
  | { readonly kind: 'u'; readonly path: string }
  | { readonly kind: '?'; readonly path: string }
  | { readonly kind: '!'; readonly path: string };

const statusEntry: fc.Arbitrary<StatusEntry> = fc.oneof(
  fc.record({ kind: fc.constant('1' as const), xy, path }),
  fc.record({ kind: fc.constant('2' as const), xy, path, orig: path }),
  fc.record({ kind: fc.constant('u' as const), path }),
  fc.record({ kind: fc.constant('?' as const), path }),
  fc.record({ kind: fc.constant('!' as const), path }),
);

const H = '0123456789abcdef0123456789abcdef01234567';
const statusLine = (e: StatusEntry): string => {
  switch (e.kind) {
    case '1':
      return `1 ${e.xy.join('')} N... 100644 100644 100644 ${H} ${H} ${gitPath(e.path)}`;
    case '2':
      return `2 ${e.xy.join('')} N... 100644 100644 100644 ${H} ${H} R87 ${gitPath(e.path)}\t${gitPath(e.orig)}`;
    case 'u':
      return `u UU N... 100644 100644 100644 100644 ${H} ${H} ${H} ${gitPath(e.path)}`;
    case '?':
    case '!':
      return `${e.kind} ${gitPath(e.path)}`;
  }
};

const branchHeader = fc.record({
  head: fc.oneof(branchName, fc.constant('(detached)')),
  upstream: fc.option(
    branchName.map((b) => `origin/${b}`),
    { nil: undefined },
  ),
  ab: fc.option(fc.tuple(fc.nat(500), fc.nat(500)), { nil: undefined }),
});

test('parseFiles: every changed file comes back with its path, group and code', () => {
  fc.assert(
    fc.property(fc.array(statusEntry, { maxLength: 8 }), (entries) => {
      const out = ['# branch.oid ' + H, '# branch.head main', ...entries.map(statusLine), ''].join('\n');
      const want = entries.flatMap((e): readonly ChangedFile[] => {
        switch (e.kind) {
          case '1':
          case '2': {
            const orig = e.kind === '2' ? { origPath: e.orig } : {};
            const [x, y] = e.xy;
            return [
              ...(x === '.' ? [] : [{ path: e.path, ...orig, code: x, group: 'staged' as const }]),
              ...(y === '.' ? [] : [{ path: e.path, ...orig, code: y, group: 'unstaged' as const }]),
            ];
          }
          case 'u':
            return [{ path: e.path, code: 'U', group: 'conflict' }];
          case '?':
            return [{ path: e.path, code: '?', group: 'untracked' }];
          case '!':
            return [];
        }
      });
      assert.deepEqual(parseFiles(out), want);
    }),
  );
});

test('parseStatus: counts and branch match the entries', () => {
  fc.assert(
    fc.property(branchHeader, fc.array(statusEntry, { maxLength: 8 }), ({ head, upstream, ab }, entries) => {
      const out = [
        '# branch.oid ' + H,
        `# branch.head ${head}`,
        ...(upstream === undefined ? [] : [`# branch.upstream ${upstream}`]),
        ...(ab === undefined ? [] : [`# branch.ab +${ab[0]} -${ab[1]}`]),
        ...entries.map(statusLine),
        '',
      ].join('\n');
      const changes = entries.flatMap((e) => (e.kind === '1' || e.kind === '2' ? [e.xy] : []));
      assert.deepEqual(parseStatus(out), {
        branch: head,
        detached: head === '(detached)',
        upstream,
        ahead: ab?.[0] ?? 0,
        behind: ab?.[1] ?? 0,
        staged: changes.filter(([x]) => x !== '.').length,
        unstaged: changes.filter(([, y]) => y !== '.').length,
        untracked: entries.filter((e) => e.kind === '?').length,
        conflicts: entries.filter((e) => e.kind === 'u').length,
      });
    }),
  );
});

const commitHead = fc.record({ hash: hex(7), author, ct: unixTime, subject }, { noNullPrototype: true });

test('parseFileLog: reads back each commit and the path the file had in it', () => {
  fc.assert(
    fc.property(fc.array(fc.record({ head: commitHead, path }), { maxLength: 5 }), (entries) => {
      // `git log --follow --name-only --format=%x01%h%x09%an%x09%ct%x09%s`
      const out = entries
        .map(({ head: c, path: p }) => `\x01${c.hash}\t${c.author}\t${c.ct}\t${c.subject}\n\n${gitPath(p)}\n`)
        .join('');
      const want: readonly FileCommit[] = entries.map(({ head: c, path: p }) => ({
        hash: c.hash,
        author: c.author,
        at: c.ct * 1000,
        subject: c.subject,
        path: p,
      }));
      assert.deepEqual(parseFileLog(out), want);
    }),
  );
});

// `git show --name-status`: "M\tpath", or "R087\told\tnew" for a rename or copy
// oxfmt-ignore
type NameStatus =
  | { readonly code: 'M' | 'A' | 'D' | 'T'; readonly path: string }
  | { readonly code: 'R' | 'C'; readonly score: number; readonly orig: string; readonly path: string };

const nameStatus: fc.Arbitrary<NameStatus> = fc.oneof(
  fc.record({ code: fc.constantFrom('M' as const, 'A' as const, 'D' as const, 'T' as const), path }),
  fc.record({
    code: fc.constantFrom('R' as const, 'C' as const),
    score: fc.integer({ min: 0, max: 100 }),
    orig: path,
    path,
  }),
);

test('parseNameStatus: reads back each file, with the old path of a rename or copy', () => {
  fc.assert(
    fc.property(fc.array(nameStatus, { maxLength: 6 }), (entries) => {
      const out = entries
        .map((e) =>
          e.code === 'R' || e.code === 'C'
            ? `${e.code}${String(e.score).padStart(3, '0')}\t${gitPath(e.orig)}\t${gitPath(e.path)}`
            : `${e.code}\t${gitPath(e.path)}`,
        )
        .join('\n');
      const want = entries.map((e): FileEntry =>
        e.code === 'R' || e.code === 'C'
          ? { path: e.path, origPath: e.orig, code: e.code }
          : { path: e.path, code: e.code },
      );
      assert.deepEqual(parseNameStatus(out + '\n'), want);
    }),
  );
});

test('gitErrorLine: one trimmed line, the fatal or error message when there is one', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.oneof(
          fc.string({ maxLength: 12 }),
          fc.constantFrom('fatal: not a git repository', '  error: bad  ', 'hint: x'),
        ),
        {
          maxLength: 5,
        },
      ),
      (lines) => {
        const line = gitErrorLine(lines.join('\n'));
        assert.ok(!line.includes('\n'));
        assert.equal(line, line.trim());
        const hit = lines.map((l) => l.trim()).find((l) => /^(fatal|error):/i.test(l));
        const last =
          lines
            .map((l) => l.trim())
            .filter((l) => l !== '')
            .at(-1) ?? '';
        assert.equal(line, hit === undefined ? last : hit.replace(/^(fatal|error):\s*/i, ''));
      },
    ),
  );
});

test('capDiff: keeps the start of the diff, at most MAX_DIFF characters, and says when it cut', () => {
  fc.assert(
    fc.property(
      fc.oneof(fc.nat(MAX_DIFF * 2), fc.constantFrom(MAX_DIFF - 1, MAX_DIFF, MAX_DIFF + 1)),
      fc.constantFrom('a', '+line\n', 'é'),
      (n, unit) => {
        const full = unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
        const { diff, truncated } = capDiff(full);
        assert.ok(diff.length <= MAX_DIFF);
        assert.ok(full.startsWith(diff));
        assert.equal(truncated, diff !== full);
      },
    ),
    { numRuns: 30 },
  );
});
