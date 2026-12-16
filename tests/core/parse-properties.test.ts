import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { Branch, ChangedFile, FileCommit, FileEntry, GraphCommit, GraphRef } from '../../src/protocol/protocol';

import {
  capDiff,
  gitErrorLine,
  MAX_DIFF,
  parseBranches,
  parseFileLog,
  parseFiles,
  parseGraphLog,
  parseNameStatus,
  parseStatus,
} from '../../src/core/git/parse';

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

test('invariant: parse-files-keep-path-group-status: parseFiles: every changed file comes back with its path, change group and status letter', () => {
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
              ...(x === '.' ? [] : [{ path: e.path, ...orig, statusLetter: x, changeGroup: 'staged' as const }]),
              ...(y === '.' ? [] : [{ path: e.path, ...orig, statusLetter: y, changeGroup: 'unstaged' as const }]),
            ];
          }
          case 'u':
            return [{ path: e.path, statusLetter: 'U', changeGroup: 'conflict' }];
          case '?':
            return [{ path: e.path, statusLetter: '?', changeGroup: 'untracked' }];
          case '!':
            return [];
        }
      });
      assert.deepEqual(parseFiles(out), want);
    }),
  );
});

test('invariant: parse-status-counts-match-entries: parseStatus: counts and branch match the entries', () => {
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
        ...(upstream === undefined ? {} : { upstream }),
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

// `git for-each-ref --format=%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:unix)%09%(HEAD)%09%(symref)`
// oxfmt-ignore
type RefEntry =
  | { readonly kind: 'local'; readonly name: string; readonly upstream: string | undefined; readonly track: string; readonly at: number | undefined; readonly current: boolean }
  | { readonly kind: 'remote'; readonly remote: string; readonly name: string; readonly at: number | undefined }
  | { readonly kind: 'remoteHead'; readonly remote: string };

const remoteName = fc.constantFrom('origin', 'upstream', 'fork');
const refEntry: fc.Arbitrary<RefEntry> = fc.oneof(
  fc.record({
    kind: fc.constant('local' as const),
    name: branchName,
    upstream: fc.option(
      branchName.map((b) => `origin/${b}`),
      { nil: undefined },
    ),
    track: fc.constantFrom('', '[ahead 1]', '[behind 2]', '[ahead 1, behind 2]', '[gone]'),
    at: fc.option(unixTime, { nil: undefined }),
    current: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant('remote' as const),
    remote: remoteName,
    name: branchName,
    at: fc.option(unixTime, { nil: undefined }),
  }),
  fc.record({ kind: fc.constant('remoteHead' as const), remote: remoteName }),
);

const refLine = (e: RefEntry): string => {
  const at = (t: number | undefined) => (t === undefined ? '' : String(t));
  switch (e.kind) {
    case 'local':
      return [`refs/heads/${e.name}`, e.name, e.upstream ?? '', e.track, at(e.at), e.current ? '*' : ' ', ''].join(
        '\t',
      );
    case 'remote':
      // git drops a trailing /HEAD from the short name of a remote-tracking ref
      return [
        `refs/remotes/${e.remote}/${e.name}`,
        `${e.remote}/${e.name}`.replace(/\/HEAD$/, ''),
        '',
        '',
        at(e.at),
        ' ',
        '',
      ].join('\t');
    case 'remoteHead':
      return [
        `refs/remotes/${e.remote}/HEAD`,
        e.remote,
        '',
        '',
        '1700000000',
        ' ',
        `refs/remotes/${e.remote}/main`,
      ].join('\t');
  }
};

test('invariant: parse-branches-all-but-remote-head: parseBranches: every branch comes back, the symbolic HEAD of a remote does not', () => {
  fc.assert(
    fc.property(fc.array(refEntry, { maxLength: 8 }), (entries) => {
      const out = entries.map(refLine).join('\n') + '\n';
      const at = (t: number | undefined) => (t === undefined ? {} : { at: t * 1000 });
      const want = entries.flatMap((e): readonly Branch[] => {
        switch (e.kind) {
          case 'local':
            return [
              {
                name: e.name,
                remote: false,
                current: e.current,
                ...(e.upstream === undefined ? {} : { upstream: e.upstream }),
                track: e.track,
                ...at(e.at),
              },
            ];
          case 'remote':
            return [
              {
                name: `${e.remote}/${e.name}`,
                remote: true,
                current: false,
                track: '',
                ...at(e.at),
              },
            ];
          case 'remoteHead':
            return [];
        }
      });
      assert.deepEqual(parseBranches(out), want);
    }),
  );
});

const commitHead = fc.record({ hash: hex(7), author, ct: unixTime, subject }, { noNullPrototype: true });

test('invariant: parse-file-log-reads-back: parseFileLog: reads back each commit and the path the file had in it', () => {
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

// `%D`: "HEAD -> main, tag: v1, origin/main", or "HEAD, ..." when detached
// oxfmt-ignore
type Decoration =
  | { readonly kind: 'head'; readonly name: string; readonly current: boolean }
  | { readonly kind: 'remote'; readonly remote: string; readonly name: string }
  | { readonly kind: 'remoteHead'; readonly remote: string }
  | { readonly kind: 'tag'; readonly name: string }
  | { readonly kind: 'detached' };

const REMOTES = ['origin', 'upstream'];
const localBranch = branchName.filter((b) => REMOTES.every((r) => !b.startsWith(`${r}/`)));
const decoration: fc.Arbitrary<Decoration> = fc.oneof(
  fc.record({ kind: fc.constant('head' as const), name: localBranch, current: fc.boolean() }),
  fc.record({ kind: fc.constant('remote' as const), remote: fc.constantFrom(...REMOTES), name: branchName }),
  fc.record({ kind: fc.constant('remoteHead' as const), remote: fc.constantFrom(...REMOTES) }),
  fc.record({ kind: fc.constant('tag' as const), name: branchName }),
  fc.constant({ kind: 'detached' as const }),
);

const decorationText = (d: Decoration): string => {
  switch (d.kind) {
    case 'head':
      return d.current ? `HEAD -> ${d.name}` : d.name;
    case 'remote':
      return `${d.remote}/${d.name}`;
    case 'remoteHead':
      return `${d.remote}/HEAD`;
    case 'tag':
      return `tag: ${d.name}`;
    case 'detached':
      return 'HEAD';
  }
};

const graphRef = (d: Decoration): readonly GraphRef[] => {
  switch (d.kind) {
    case 'head':
      return [{ name: d.name, kind: 'head', ...(d.current ? { current: true } : {}) }];
    case 'remote':
      return [{ name: `${d.remote}/${d.name}`, kind: 'remote' }];
    case 'tag':
      return [{ name: d.name, kind: 'tag' }];
    case 'remoteHead':
    case 'detached':
      return [];
  }
};

const graphEntry = fc.record(
  {
    head: commitHead,
    hash: hex(40),
    parents: fc.array(hex(40), { maxLength: 3 }),
    refs: fc.array(decoration, { maxLength: 4 }),
  },
  { noNullPrototype: true },
);

test('invariant: parse-graph-log-reads-back: parseGraphLog: reads back hash, parents, author, time, references and subject', () => {
  fc.assert(
    fc.property(fc.array(graphEntry, { maxLength: 5 }), (entries) => {
      // `git log --format=%x01%H%x09%P%x09%an%x09%ct%x09%D%x09%s`
      const out = entries
        .map(
          (e) =>
            `\x01${e.hash}\t${e.parents.join(' ')}\t${e.head.author}\t${e.head.ct}\t${e.refs.map(decorationText).join(', ')}\t${e.head.subject}\n`,
        )
        .join('');
      const want: readonly GraphCommit[] = entries.map((e) => ({
        hash: e.hash,
        author: e.head.author,
        at: e.head.ct * 1000,
        subject: e.head.subject,
        parents: e.parents,
        refs: e.refs.flatMap(graphRef),
      }));
      assert.deepEqual(parseGraphLog(out, REMOTES), want);
    }),
  );
});

// `git show --name-status`: "M\tpath", or "R087\told\tnew" for a rename or copy
// oxfmt-ignore
type NameStatus =
  | { readonly statusLetter: 'M' | 'A' | 'D' | 'T'; readonly path: string }
  | { readonly statusLetter: 'R' | 'C'; readonly score: number; readonly orig: string; readonly path: string };

const nameStatus: fc.Arbitrary<NameStatus> = fc.oneof(
  fc.record({ statusLetter: fc.constantFrom('M' as const, 'A' as const, 'D' as const, 'T' as const), path }),
  fc.record({
    statusLetter: fc.constantFrom('R' as const, 'C' as const),
    score: fc.integer({ min: 0, max: 100 }),
    orig: path,
    path,
  }),
);

test('invariant: parse-name-status-reads-back: parseNameStatus: reads back each file, with the old path of a rename or copy', () => {
  fc.assert(
    fc.property(fc.array(nameStatus, { maxLength: 6 }), (entries) => {
      const out = entries
        .map((e) =>
          e.statusLetter === 'R' || e.statusLetter === 'C'
            ? `${e.statusLetter}${String(e.score).padStart(3, '0')}\t${gitPath(e.orig)}\t${gitPath(e.path)}`
            : `${e.statusLetter}\t${gitPath(e.path)}`,
        )
        .join('\n');
      const want = entries.map((e): FileEntry =>
        e.statusLetter === 'R' || e.statusLetter === 'C'
          ? { path: e.path, origPath: e.orig, statusLetter: e.statusLetter }
          : { path: e.path, statusLetter: e.statusLetter },
      );
      assert.deepEqual(parseNameStatus(out + '\n'), want);
    }),
  );
});

test('invariant: git-error-line-one-trimmed: gitErrorLine: one trimmed line, the fatal or error message when there is one', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.oneof(
          fc.string({ maxLength: 12 }),
          fc.constantFrom('fatal: not a git repository', '  error: bad  ', 'hint: x', 'use -f to override'),
        ),
        {
          maxLength: 5,
        },
      ),
      (lines) => {
        const line = gitErrorLine(lines.join('\n'));
        assert.ok(!line.includes('\n'));
        assert.equal(line, line.trim());
        const trimmed = lines.flatMap((l) => l.split('\n')).map((l) => l.trim());
        const hit = trimmed.find((l) => /^(fatal|error):/i.test(l));
        const last = trimmed.filter((l) => l !== '').at(-1) ?? '';
        if (hit === undefined) assert.equal(line, last);
        else assert.ok(line.startsWith(hit.replace(/^(fatal|error):\s*/i, '')));
      },
    ),
  );
});

const GIT_PREFIX = /^(fatal|error|warning|hint):/i;
const oneLine = fc.string({ maxLength: 10 }).filter((s) => !s.includes('\n'));
const plainLine = oneLine.map((s) => s.trim()).filter((s) => s !== '' && !GIT_PREFIX.test(s));
const notHit = oneLine.filter((s) => !/^(fatal|error):/i.test(s.trim()));
// What may follow the continuation: nothing, a blank line, or another prefixed line
const stop = fc.oneof(
  fc.constant([]),
  fc
    .tuple(fc.constantFrom('', '  ', 'hint: x', 'fatal: y', 'warning: z'), fc.array(oneLine, { maxLength: 3 }))
    .map(([first, more]) => [first, ...more]),
);

test('invariant: git-error-line-joins-continuation: gitErrorLine: the unprefixed lines right after the fatal or error line are joined to it, up to a blank or prefixed line', () => {
  fc.assert(
    fc.property(
      fc.array(notHit, { maxLength: 3 }),
      fc.constantFrom('fatal', 'error', 'FATAL'),
      plainLine,
      fc.array(plainLine, { maxLength: 3 }),
      stop,
      (before, prefix, head, continuation, after) => {
        const message = [...before, `${prefix}: ${head}`, ...continuation, ...after].join('\n');
        assert.equal(gitErrorLine(message), [head, ...continuation].join(' '));
      },
    ),
  );
});

test('invariant: cap-diff-keeps-start-within-max: capDiff: keeps the start of the diff, at most MAX_DIFF characters, and says when it cut', () => {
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
