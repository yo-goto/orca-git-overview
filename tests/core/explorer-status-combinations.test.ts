import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, test } from 'vitest';

import { parseFiles } from '../../src/core/git/parse';
import { changesUnder, stagedState } from '../../src/core/repo/changes';
import { explorerFiles } from '../../src/core/repo/explorer';
import { statusOfLetter } from '../../src/core/status';

// Every way a file row of the Explorer can look: status letter, color and Staged mark
const LOOKS = [
  'M warn',
  'M warn S',
  'M warn S-dim',
  'T retyped',
  'T retyped S',
  'T retyped S-dim',
  'A ok',
  'A ok S',
  'A ok S-dim',
  'R info',
  'R info S',
  'R info S-dim',
  'C info',
  'C info S',
  'C info S-dim',
  '? ok',
  '? ok S-dim',
  'U conflict',
] as const;
type Look = (typeof LOOKS)[number] | 'plain' | 'not listed';

const MARK = { all: ' S', some: ' S-dim' } as const;

const look = (status: string, listed: readonly string[], path: string): Look => {
  const changes = parseFiles(status);
  const file = explorerFiles(listed, changes).find((f) => f.path === path);
  if (!file) return 'not listed';
  const staged = stagedState(changes, path);
  const mark = staged === undefined ? '' : MARK[staged];
  if (file.statusLetter === undefined) {
    assert.equal(mark, '');
    return 'plain';
  }
  return `${file.statusLetter} ${statusOfLetter(file.statusLetter)}${mark}` as Look;
};

const base = mkdtempSync(join(tmpdir(), 'repo-deck-looks-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const lines = (from: number): string => Array.from({ length: 30 }, (_, i) => `line ${from + i}\n`).join('');

type Repo = {
  readonly git: (...args: string[]) => string;
  readonly write: (file: string, text: string) => void;
  readonly edit: (file: string) => void;
  readonly toLink: (file: string) => void;
  readonly move: (from: string, to: string) => void;
  readonly remove: (file: string) => void;
};

/** A repo with one commit holding `a` and `keep`. */
const newRepo = (): Repo & { readonly dir: string } => {
  const dir = mkdtempSync(join(base, 'r-'));
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env });
  const write = (file: string, text: string): void => writeFileSync(join(dir, file), text);
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  write('a', lines(0));
  write('keep', lines(100));
  git('add', '.');
  git('commit', '-qm', 'init');
  return {
    dir,
    git,
    write,
    edit: (file) => appendFileSync(join(dir, file), 'more\n'),
    toLink: (file) => {
      unlinkSync(join(dir, file));
      symlinkSync('keep', join(dir, file));
    },
    move: (from, to) => renameSync(join(dir, from), join(dir, to)),
    remove: (file) => unlinkSync(join(dir, file)),
  };
};

const conflict = ({ git, write }: Repo): void => {
  git('checkout', '-qb', 'other');
  write('a', 'theirs\n');
  git('commit', '-qam', 'theirs');
  git('checkout', '-q', 'main');
  write('a', 'ours\n');
  git('commit', '-qam', 'ours');
  assert.throws(() => git('merge', 'other'));
};

/** Git finds a copy only with this setting, and only from a file that changed too. */
const copy = ({ git, write, edit }: Repo): void => {
  git('config', 'status.renames', 'copies');
  write('b', lines(0));
  edit('a');
};

type Case = readonly [name: string, path: string, expected: Look, make: (repo: Repo) => void];

const CASES: readonly Case[] = [
  ['nothing changed', 'a', 'plain', () => {}],
  ['edited', 'a', 'M warn', (r) => r.edit('a')],
  ['edit staged', 'a', 'M warn S', (r) => (r.edit('a'), r.git('add', 'a'))],
  ['edited again after staging', 'a', 'M warn S-dim', (r) => (r.edit('a'), r.git('add', 'a'), r.edit('a'))],
  ['turned into a link', 'a', 'T retyped', (r) => r.toLink('a')],
  ['link staged', 'a', 'T retyped S', (r) => (r.toLink('a'), r.git('add', 'a'))],
  ['link after a staged edit', 'a', 'T retyped S-dim', (r) => (r.edit('a'), r.git('add', 'a'), r.toLink('a'))],
  ['new file with intent to add', 'b', 'A ok', (r) => (r.write('b', 'b\n'), r.git('add', '-N', 'b'))],
  ['new file staged', 'b', 'A ok S', (r) => (r.write('b', 'b\n'), r.git('add', 'b'))],
  ['staged new file edited', 'b', 'A ok S-dim', (r) => (r.write('b', 'b\n'), r.git('add', 'b'), r.edit('b'))],
  ['moved, intent to add', 'b', 'R info', (r) => (r.move('a', 'b'), r.git('add', '-N', 'b'))],
  ['move staged', 'b', 'R info S', (r) => r.git('mv', 'a', 'b')],
  ['staged move edited', 'b', 'R info S-dim', (r) => (r.git('mv', 'a', 'b'), r.edit('b'))],
  ['copy with intent to add', 'b', 'C info', (r) => (copy(r), r.git('add', '-N', 'b'))],
  ['copy staged', 'b', 'C info S', (r) => (copy(r), r.git('add', 'a', 'b'))],
  ['staged copy edited', 'b', 'C info S-dim', (r) => (copy(r), r.git('add', 'a', 'b'), r.edit('b'))],
  ['untracked', 'b', '? ok', (r) => r.write('b', 'b\n')],
  ['removal staged, file kept', 'a', '? ok S-dim', (r) => r.git('rm', '-q', '--cached', 'a')],
  ['conflict', 'a', 'U conflict', conflict],
  ['deleted', 'a', 'not listed', (r) => r.remove('a')],
  ['deletion staged', 'a', 'not listed', (r) => r.git('rm', '-q', 'a')],
  ['deleted after a staged edit', 'a', 'not listed', (r) => (r.edit('a'), r.git('add', 'a'), r.remove('a'))],
];

// The same arguments as `repo.files` and `repo.tree` of the worker
test.each(CASES)('%s: %s looks "%s"', (_, path, expected, make) => {
  const repo = newRepo();
  make(repo);
  const status = repo.git('status', '--porcelain=v2', '--untracked-files=all', '--ignore-submodules=all');
  const listed = repo.git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate');
  assert.equal(look(status, listed.split('\0').filter(Boolean), path), expected);
});

test('every look is produced by one of the repos above', () => {
  assert.deepEqual(new Set(CASES.map((c) => c[2])), new Set<Look>([...LOOKS, 'plain', 'not listed']));
});

const entry = (xy: string): string => {
  const meta = 'N... 100644 100644 100644 1111111 2222222';
  return /[RC]/.test(xy) ? `2 ${xy} ${meta} R100 p\told` : `1 ${xy} ${meta} p`;
};
const pairs = (xs: string, ys: string): readonly string[] =>
  xs.split('').flatMap((x) => ys.split('').map((y) => x + y));

// Every status a path can have: ordinary, intent to add, renamed or copied, untracked, unmerged
const STATUSES: readonly string[] = [
  ...[...pairs('.MTAD', '.MTD').filter((xy) => xy !== '..'), '.A'].map(entry),
  ...[...pairs('RC', '.MTD'), ...pairs('.MTA', 'RC')].map(entry),
  '? p',
  `${entry('D.')}\n? p`,
  ...['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].map((xy) => `u ${xy} N... 1 2 3 4 h1 h2 h3 p`),
];

test('no status of a path gives a look that is not in the list', () => {
  const seen = new Set(STATUSES.map((s) => look(s, ['p'], 'p')));
  seen.delete('not listed');
  assert.deepEqual(seen, new Set<Look>(LOOKS));
  assert.ok(STATUSES.every((s) => changesUnder(parseFiles(s), 'p').length > 0));
});
