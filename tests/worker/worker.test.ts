import assert from 'node:assert/strict';
import { test } from 'vitest';

import { clampLimit } from '../../src/core/git/args';
import {
  capDiff,
  gitErrorLine,
  parseBranches,
  parseFileLog,
  parseFiles,
  parseGraphLog,
  parseNameStatus,
  parseRefs,
  parseStatus,
} from '../../src/core/git/parse';

import { assertHash, assertRel, discardArgs, stageArgs } from '../../src/worker/args';

test('parseStatus: branch, upstream, ahead/behind and counts', () => {
  const out = [
    '# branch.oid abc',
    '# branch.head develop',
    '# branch.upstream origin/develop',
    '# branch.ab +2 -1',
    '1 M. N... 100644 100644 100644 a b staged.ts',
    '1 .M N... 100644 100644 100644 a b dirty.ts',
    '1 MM N... 100644 100644 100644 a b both.ts',
    'u UU N... 100644 100644 100644 100644 a b c conflict.ts',
    '? new.txt',
  ].join('\n');
  const s = parseStatus(out);
  assert.equal(s.branch, 'develop');
  assert.equal(s.upstream, 'origin/develop');
  assert.deepEqual([s.ahead, s.behind], [2, 1]);
  assert.deepEqual([s.staged, s.unstaged, s.untracked, s.conflicts], [2, 2, 1, 1]);
  assert.equal(parseStatus('# branch.head (detached)').detached, true);
});

test('parseFiles: a file that is staged and modified appears twice; spaces in names', () => {
  const out = [
    '1 MM N... 100644 100644 100644 a b src/a b.ts',
    '2 R. N... 100644 100644 100644 a b R100 new.ts\told.ts',
    '? dir/x.txt',
  ].join('\n');
  const files = parseFiles(out);
  assert.deepEqual(
    files.map((f) => [f.path, f.changeGroup, f.statusLetter]),
    [
      ['src/a b.ts', 'staged', 'M'],
      ['src/a b.ts', 'unstaged', 'M'],
      ['new.ts', 'staged', 'R'],
      ['dir/x.txt', 'untracked', '?'],
    ],
  );
  assert.equal(files[2]!.origPath, 'old.ts');
});

test('parseBranches: skips the remote HEAD, recognizes the current branch and remotes', () => {
  const out = [
    'refs/heads/main\tmain\torigin/main\t[ahead 1]\t1700000000\t*\t',
    'refs/remotes/origin/HEAD\torigin\t\t\t1700000000\t\trefs/remotes/origin/main',
    'refs/remotes/origin/main\torigin/main\t\t\t1700000000\t\t',
  ].join('\n');
  const b = parseBranches(out);
  assert.equal(b.length, 2);
  assert.equal(b[0]!.current, true);
  assert.equal(b[0]!.track, '[ahead 1]');
  assert.equal(b[1]!.remote, true);
});

test('parseRefs: HEAD, tags and remotes', () => {
  const refs = parseRefs('HEAD -> develop, tag: v1, origin/develop, origin/HEAD, feat/x', ['origin']);
  assert.deepEqual(refs, [
    { name: 'develop', kind: 'head', current: true },
    { name: 'v1', kind: 'tag' },
    { name: 'origin/develop', kind: 'remote' },
    { name: 'feat/x', kind: 'head' },
  ]);
});

test('parseGraphLog: multiple parents and a subject with a tab', () => {
  const out = '\x01aaa\tbbb ccc\tAnn\t1700000000\tHEAD -> main\tfix:\tdue tab\n\x01bbb\t\tBob\t1699999999\t\tinizio\n';
  const c = parseGraphLog(out, []);
  assert.equal(c.length, 2);
  assert.deepEqual(c[0]!.parents, ['bbb', 'ccc']);
  assert.equal(c[0]!.subject, 'fix:\tdue tab');
  assert.deepEqual(c[1]!.parents, []);
});

test('parseFileLog: takes the path of the file in the commit (renames)', () => {
  const out = '\x01abc\tAnn\t1700000000\tsoggetto\n\nold/name.ts\n\x01def\tAnn\t1600000000\tprima\n\nname.ts\n';
  const c = parseFileLog(out);
  assert.deepEqual(
    c.map((x) => x.path),
    ['old/name.ts', 'name.ts'],
  );
});

test('parseNameStatus: a rename with two paths', () => {
  const f = parseNameStatus('M\ta.ts\nR100\told.ts\tnew.ts\n');
  assert.deepEqual(
    f.map((x) => [x.statusLetter, x.path, x.origPath]),
    [
      ['M', 'a.ts', undefined],
      ['R', 'new.ts', 'old.ts'],
    ],
  );
});

test('assertRel rejects absolute paths, .. and NUL', () => {
  assert.equal(assertRel('src/a.ts'), 'src/a.ts');
  for (const bad of ['/etc/passwd', '../x', 'a/../../x', '', 'a\0b']) assert.throws(() => assertRel(bad));
});

test('assertHash accepts only hex of 4-64 characters (SHA-1 and SHA-256)', () => {
  assert.equal(assertHash('abc1234'), 'abc1234');
  assert.equal(assertHash('a'.repeat(64)), 'a'.repeat(64));
  for (const bad of ['--all', 'abc', 'xyz1234', '-n1', 'a'.repeat(65)]) assert.throws(() => assertHash(bad));
});

test('clampLimit clamps and falls back to the default', () => {
  assert.equal(clampLimit(10), 10);
  assert.equal(clampLimit(0), 1);
  assert.equal(clampLimit(1e9), 5000);
  assert.equal(clampLimit('x'), 300);
  assert.equal(clampLimit('x', 100), 100);
});

test('gitErrorLine: takes the fatal line, not the last line of the hint', () => {
  const msg = [
    'Command failed: git fetch --quiet --no-tags',
    "fatal: '/x/y.git' does not appear to be a git repository",
    'fatal: Could not read from remote repository.',
    '',
    'Please make sure you have the correct access rights',
    'and the repository exists.',
  ].join('\n');
  assert.equal(gitErrorLine(msg), "'/x/y.git' does not appear to be a git repository");
  assert.equal(gitErrorLine('boom\n\nlast line\n'), 'last line');
  assert.equal(gitErrorLine(''), '');
});

test('gitErrorLine: joins the lines that continue the fatal line', () => {
  const locked = [
    'Command failed: git worktree remove /r/feat',
    'fatal: cannot remove a locked working tree;',
    "use 'remove -f -f' to override or unlock first",
  ].join('\n');
  assert.equal(
    gitErrorLine(locked),
    "cannot remove a locked working tree; use 'remove -f -f' to override or unlock first",
  );
  assert.equal(gitErrorLine('error: bad thing\nhint: try this\nhint: or that'), 'bad thing');
});

test('capDiff: below the limit it does not truncate, above it does and reports it', () => {
  assert.deepEqual(capDiff('abc'), { diff: 'abc', truncated: false });
  const big = capDiff('x'.repeat(400_001));
  assert.equal(big.truncated, true);
  assert.equal(big.diff.length, 400_000);
});

test('stageArgs: literal pathspecs, validated paths, known operation', () => {
  assert.deepEqual(stageArgs('stage', [':(glob)*', 'a b.ts']), [
    '--literal-pathspecs',
    'add',
    '--',
    ':(glob)*',
    'a b.ts',
  ]);
  assert.deepEqual(stageArgs('unstage', ['new.ts', 'old.ts']), [
    '--literal-pathspecs',
    'reset',
    '-q',
    '--',
    'new.ts',
    'old.ts',
  ]);
  assert.throws(() => stageArgs('stage', []));
  assert.throws(() => stageArgs('stage', ['../x']));
  assert.throws(() => stageArgs('unstage', ['/etc/passwd']));
  assert.throws(() => stageArgs('drop', ['a']));
});

test('discardArgs: literal pathspecs, validated paths, only unstaged or untracked', () => {
  assert.deepEqual(discardArgs('unstaged', [':(glob)*', 'b']), [
    '--literal-pathspecs',
    'restore',
    '--worktree',
    '--',
    ':(glob)*',
    'b',
  ]);
  assert.deepEqual(discardArgs('untracked', ['a b.ts']), ['--literal-pathspecs', 'clean', '-f', '-q', '--', 'a b.ts']);
  assert.throws(() => discardArgs('unstaged', ['a', '../x']), /invalid path/);
  assert.throws(() => discardArgs('untracked', ['/etc/passwd']), /invalid path/);
  assert.throws(() => discardArgs('staged', ['a']), /invalid operation/);
  assert.throws(() => discardArgs('conflict', ['a']), /invalid operation/);
  assert.throws(() => discardArgs('unstaged', []), /invalid path/);
});
