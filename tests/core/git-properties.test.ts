import fc from 'fast-check';
import assert from 'node:assert/strict';
import { posix, win32 } from 'node:path';
import { test } from 'vitest';

import {
  clampDepth,
  clampLimit,
  commitDiffArgs,
  diffArgs,
  discardArgs,
  isHash,
  isRelPath,
  stageArgs,
} from '../../src/core/git/args';
import { parseHeadCommit } from '../../src/core/git/parse';
import { unquoteC } from '../../src/core/git/quote';
import {
  appendTrustedDir,
  autoTrusts,
  isInside,
  isTrustedDir,
  locationFailure,
  parseConfigZ,
  parseTrustedDirs,
  parseWorktreesZ,
  riskyConfigKeys,
  type ConfigEntry,
} from '../../src/core/git/safety';

import { quoteC } from './git-quote';

const text = (maxLength: number) => fc.string({ unit: 'binary', maxLength });
const without = (chars: readonly string[]) => (s: string) => chars.every((c) => !s.includes(c));

const segment = fc.oneof(fc.constantFrom('..', '.', '-', '--', '-rf', '~', 'a b', 'C:', 'a\0b', ''), text(8));
const anyPath = fc
  .tuple(
    fc.constantFrom('', '/', '\\', 'C:\\', 'C:/', '\\\\srv\\'),
    fc.array(segment, { minLength: 1, maxLength: 4 }),
    fc.constantFrom('/', '\\'),
  )
  .map(([head, segs, sep]) => head + segs.join(sep));
const platform = fc.constantFrom(
  (p: string) => posix.isAbsolute(p),
  (p: string) => win32.isAbsolute(p),
);

const safeName = fc.oneof(
  fc.constantFrom('-rf', '--force', 'a b', '.hidden', 'ファイル'),
  fc.stringMatching(/^[\w -]{1,10}$/),
);
const safePath = fc.array(safeName, { minLength: 1, maxLength: 3 }).map((s) => s.join('/'));

const isRel = (p: string) => isRelPath(p, (q) => posix.isAbsolute(q));
const relPath = anyPath.filter(isRel);
const x = 'x';
const zeros = '0000';
assert.ok(isRel(x) && isHash(zeros));

const STAGE_OPS = ['stage', 'unstage'];
const DISCARD_GROUPS = ['unstaged', 'untracked'];
const OPS = [...STAGE_OPS, ...DISCARD_GROUPS, 'staged', 'rm', ''];

const pathsAfterSeparator = (args: readonly string[]) => args.slice(args.indexOf('--') + 1);
const optionsBeforeSeparator = (args: readonly string[]) => args.slice(0, args.indexOf('--'));

const isUnsafe = (file: unknown, isAbsolute: (p: string) => boolean) =>
  typeof file !== 'string' ||
  file === '' ||
  file.includes('\0') ||
  isAbsolute(file) ||
  file.split(/[\\/]/).includes('..');

test('invariant: stage-discard-paths-after-double-dash: stageArgs and discardArgs: files only after --, options never depend on them, unsafe paths rejected', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...OPS),
      fc.array(fc.oneof(anyPath, anyPath, fc.anything()), { maxLength: 5 }),
      platform,
      (op, files, isAbsolute) => {
        const results = [
          [stageArgs(op, files, isAbsolute), stageArgs(op, ['x'], isAbsolute)],
          [discardArgs(op, files, isAbsolute), discardArgs(op, ['x'], isAbsolute)],
        ] as const;
        for (const [r, ref] of results) {
          if (!r.ok) continue;
          assert.ok(ref.ok);
          assert.deepEqual(pathsAfterSeparator(r.value), files);
          assert.deepEqual(optionsBeforeSeparator(r.value), optionsBeforeSeparator(ref.value));
          assert.ok(files.every((f) => !isUnsafe(f, isAbsolute)));
        }
      },
    ),
  );
});

test('invariant: stage-discard-accepts-plain-relative-paths: stageArgs and discardArgs: plain relative paths, even ones that look like options, are accepted', () => {
  fc.assert(
    fc.property(
      fc.array(safePath, { minLength: 1, maxLength: 20 }),
      platform,
      fc.constantFrom(...STAGE_OPS),
      fc.constantFrom(...DISCARD_GROUPS),
      (files, isAbsolute, op, changeGroup) => {
        assert.equal(stageArgs(op, files, isAbsolute).ok, true);
        assert.equal(discardArgs(changeGroup, files, isAbsolute).ok, true);
      },
    ),
  );
});

test('invariant: hash-accepted-is-hex: isHash: an accepted value is hexadecimal, so never an option', () => {
  fc.assert(
    fc.property(fc.oneof(text(70), fc.stringMatching(/^-?[0-9a-fA-Fg]{0,70}$/)), (h) => {
      if (isHash(h)) assert.match(h, /^[0-9a-f]+$/i);
    }),
  );
});

test('invariant: commit-diff-hash-before-double-dash: commitDiffArgs: the hash comes just before --, and only the given paths after it', () => {
  const ref = commitDiffArgs(zeros, x);
  fc.assert(
    fc.property(
      fc.stringMatching(/^[0-9a-f]{4,64}$/).filter(isHash),
      relPath,
      fc.option(relPath, { nil: undefined }),
      (hash, file, orig) => {
        const args = commitDiffArgs(hash, file, orig);
        const sep = args.indexOf('--');
        assert.deepEqual(args.slice(0, sep - 1), ref.slice(0, ref.indexOf('--') - 1));
        assert.equal(args[sep - 1], hash);
        const paths = args.slice(sep + 1);
        assert.ok(paths.includes(file));
        assert.ok(paths.every((p) => p === file || p === orig));
      },
    ),
  );
});

test('invariant: diff-file-is-last-argument: diffArgs: the file is the last argument, after a fixed list of options', () => {
  fc.assert(
    fc.property(
      relPath,
      fc.constantFrom('staged', 'unstaged', 'untracked', 'conflict') as fc.Arbitrary<'staged'>,
      (file, changeGroup) => {
        const args = diffArgs(file, changeGroup);
        assert.equal(args.at(-1), file);
        assert.deepEqual(optionsBeforeSeparator(args), optionsBeforeSeparator(diffArgs(x, changeGroup)));
      },
    ),
  );
});

test('invariant: clamp-results-integer-in-range: clampLimit and clampDepth: always an integer in range', () => {
  fc.assert(
    fc.property(fc.anything(), fc.integer({ min: 1, max: 1_000_000 }), (v, max) => {
      const limit = clampLimit(v, max);
      assert.ok(Number.isInteger(limit) && limit >= 1 && limit <= max);
      const depth = clampDepth(v);
      assert.ok(Number.isInteger(depth) && depth >= 0 && depth <= 6);
    }),
    { examples: [[{ toString: '' }, 300]] },
  );
});

const name = fc.string({ unit: 'binary', minLength: 1, maxLength: 6 }).filter(without(['/', '\\']));
const absDir = fc.array(name, { minLength: 1, maxLength: 3 }).map((s) => '/' + s.join('/'));
const trailing = fc.constantFrom('', '/', '//');

test('invariant: inside-children-yes-siblings-no: isInside: children are inside, siblings sharing a prefix and parents are not', () => {
  fc.assert(
    fc.property(absDir, trailing, fc.array(name, { minLength: 1, maxLength: 3 }), name, (dir, slash, rest, suffix) => {
      const child = dir + '/' + rest.join('/');
      assert.equal(isInside(dir, dir + slash), true);
      assert.equal(isInside(child, dir + slash), true);
      assert.equal(isInside(dir + suffix, dir + slash), false);
      assert.equal(isInside(dir, child), false);
    }),
  );
});

test('invariant: auto-trust-root-and-depth-one: autoTrusts: only the root, plus its direct children at depth 1', () => {
  fc.assert(
    fc.property(absDir, trailing, fc.constantFrom(0, 1), name, name, (root, slash, depth, a, b) => {
      const auto = { root: root + slash, depth };
      assert.equal(autoTrusts(auto, root), true);
      assert.equal(autoTrusts(auto, `${root}/${a}`), depth === 1);
      assert.equal(autoTrusts(auto, `${root}/${a}/${b}`), false);
      assert.equal(autoTrusts(auto, root + a), false);
      assert.equal(autoTrusts(undefined, root), false);
    }),
  );
});

const system = fc.constantFrom({ d: ':', home: '/home/u' }, { d: ';', home: 'C:\\Users\\u' });
const trustedRaw = fc
  .array(
    fc.tuple(fc.oneof(anyPath, fc.constantFrom('~', '~/x', ' /a ', '')), fc.constantFrom('\n', '\r\n', ':', ';')),
    {
      maxLength: 6,
    },
  )
  .map((parts) => parts.flat().join(''));

test('invariant: trusted-dirs-parse-absolute-trimmed: parseTrustedDirs: every result is a trimmed absolute path without a separator', () => {
  fc.assert(
    fc.property(fc.oneof(trustedRaw, text(30), fc.anything()), system, (raw, { d, home }) => {
      for (const dir of parseTrustedDirs(raw, d, home)) {
        assert.match(dir, /^(\/|[A-Za-z]:[\\/])/);
        assert.equal(dir, dir.trim());
        assert.ok(!dir.includes('\n') && !dir.includes(d));
      }
    }),
  );
});

test('invariant: trusted-dir-append-keeps-existing: appendTrustedDir: keeps the existing folders and adds the new one last', () => {
  fc.assert(
    fc.property(fc.oneof(trustedRaw, text(30)), absDir, system, (raw, dir, { d, home }) => {
      fc.pre(dir === dir.trim() && without(['\n', d])(dir));
      assert.deepEqual(parseTrustedDirs(appendTrustedDir(raw, dir, d), d, home), [
        ...parseTrustedDirs(raw, d, home),
        dir,
      ]);
    }),
  );
});

// git config subsections may hold any character except NUL and LF, including an empty name
const subsection = text(8).filter(without(['\0', '\n']));
const riskyKey = fc
  .tuple(
    fc.constantFrom(
      'filter.%.clean',
      'filter.%.smudge',
      'filter.%.process',
      'credential.%.helper',
      'gpg.%.program',
      'diff.%.command',
      'diff.%.textconv',
      'merge.%.driver',
      'remote.%.uploadpack',
      'remote.%.receivepack',
      'protocol.%.allow',
    ),
    subsection,
  )
  .map(([template, sub]) => template.replace('%', sub));

// `git config --list --show-scope -z`: scope NUL key [LF value] NUL
const configEntry = fc.record(
  {
    scope: fc.constantFrom('local', 'worktree', 'global', 'system', 'command'),
    key: fc.oneof(riskyKey, text(12).filter(without(['\0', '\n']))),
    value: fc.option(fc.oneof(text(12).filter(without(['\0'])), fc.constantFrom('a\nb', '\n', 'x\ny\n')), {
      nil: undefined,
    }),
  },
  { noNullPrototype: true },
);
const configZ = (entries: readonly ConfigEntry[]) =>
  entries.map((e) => `${e.scope}\0${e.key}${e.value === undefined ? '' : '\n' + e.value}\0`).join('');

test('invariant: config-z-parse-reads-back: parseConfigZ: reads back what git prints', () => {
  fc.assert(
    fc.property(fc.array(configEntry, { maxLength: 6 }), (entries) => {
      assert.deepEqual(parseConfigZ(configZ(entries)), entries);
    }),
  );
});

// `git worktree list --porcelain -z`: one attribute per NUL, an empty attribute ends a worktree
const worktree = fc.record(
  {
    path: text(12).filter(without(['\0'])),
    bare: fc.boolean(),
    prunable: fc.option(fc.constantFrom('prunable', 'prunable gitdir file points to non-existent location'), {
      nil: undefined,
    }),
    branch: fc.option(text(8).filter(without(['\0'])), { nil: undefined }),
    extra: fc.subarray(['HEAD 0123abcd', 'locked', 'locked some reason']),
  },
  { noNullPrototype: true },
);

test('invariant: worktrees-z-parse-reads-back: parseWorktreesZ: reads back what git prints', () => {
  fc.assert(
    fc.property(fc.array(worktree, { maxLength: 5 }), (wts) => {
      const out = wts
        .map(
          (w) =>
            [
              `worktree ${w.path}`,
              ...(w.bare ? ['bare'] : []),
              ...(w.branch === undefined ? ['detached'] : [`branch refs/heads/${w.branch}`]),
              ...w.extra,
              ...(w.prunable === undefined ? [] : [w.prunable]),
              '',
            ].join('\0') + '\0',
        )
        .join('');
      assert.deepEqual(
        parseWorktreesZ(out),
        wts.map(({ path, bare, prunable, branch }) => ({ path, bare, prunable: prunable !== undefined, branch })),
      );
    }),
  );
});

test('invariant: risky-config-keys-scope-monotonic: riskyConfigKeys: only local and worktree scopes count, and more entries never hide a key', () => {
  fc.assert(
    fc.property(fc.array(configEntry, { maxLength: 6 }), fc.array(configEntry, { maxLength: 6 }), (a, b) => {
      const keys = riskyConfigKeys(a);
      assert.deepEqual(keys, riskyConfigKeys(a.filter((e) => e.scope === 'local' || e.scope === 'worktree')));
      assert.deepEqual(keys, [...new Set(keys)].sort());
      const more = riskyConfigKeys([...a, ...b]);
      assert.ok(keys.every((k) => more.includes(k)));
    }),
  );
});

test('invariant: risky-config-key-in-local-reported: riskyConfigKeys: a command-running key in local config is always reported', () => {
  fc.assert(
    fc.property(riskyKey, fc.constantFrom('local', 'worktree'), text(12), (key, scope, value) => {
      assert.ok(riskyConfigKeys([{ scope, key, value }]).includes(key));
    }),
  );
});

test('invariant: unquote-c-inverts-git-quoting: unquoteC: undoes git quoting, and leaves unquoted paths alone', () => {
  fc.assert(
    fc.property(text(16), fc.boolean(), (s, quotePath) => {
      assert.equal(unquoteC(quoteC(s, quotePath)), s);
      if (!s.startsWith('"')) assert.equal(unquoteC(s), s);
    }),
  );
});

test('invariant: trusted-dir-refused-if-any-git-dir-outside: isTrustedDir: one git directory outside is enough to refuse, and trusting it accepts again', () => {
  fc.assert(
    fc.property(absDir, fc.array(name, { maxLength: 3 }), absDir, (root, rest, other) => {
      fc.pre(!isInside(other, root));
      const real = [root, ...rest].join('/');
      const trust = { trusted: [root] };
      assert.equal(isTrustedDir(real, { real, gitDirs: [real] }, trust), true);
      const linked = { real, gitDirs: [real, other] };
      assert.equal(isTrustedDir(real, linked, trust), false);
      assert.deepEqual(locationFailure(linked, trust), { reason: 'gitdir-outside', detail: other });
      assert.equal(isTrustedDir(real, linked, { trusted: [root, other] }), true);
    }),
  );
});

test('invariant: trusted-dir-unresolvable-refused-with-reason: isTrustedDir: a folder that cannot be resolved or followed is refused with its reason', () => {
  const trust = { trusted: ['/t'] };
  for (const [location, reason] of [
    [{ real: undefined, gitDirs: undefined }, 'outside-trusted'],
    [{ real: '/o', gitDirs: ['/t/x'] }, 'outside-trusted'],
    [{ real: '/t/x', gitDirs: undefined }, 'bad-git'],
  ] as const) {
    assert.equal(isTrustedDir('/t/x', location, trust), false);
    assert.equal(locationFailure(location, trust).reason, reason);
  }
});

test('invariant: head-commit-parse-reads-back: parseHeadCommit: reads back the number of parents and the message', () => {
  const parent = fc.constantFrom('a1b2c3d', 'ffff000', '0123456');
  const message = fc.string().filter((s) => !s.includes('\0'));
  fc.assert(
    fc.property(fc.array(parent, { maxLength: 3 }), message, (parents, text) => {
      assert.deepEqual(parseHeadCommit(`${parents.join(' ')}\0${text}\n`), {
        parents: parents.length,
        message: text.trim(),
      });
    }),
  );
});
