import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isInside,
  parseConfigZ,
  parseGitFile,
  parseTrustedDirs,
  parseWorktreesZ,
  riskyConfigKeys,
} from '../shared/safety';

test('isInside: same folder and children only', () => {
  assert.equal(isInside('/a/b', '/a/b'), true);
  assert.equal(isInside('/a/b/c', '/a/b/'), true);
  assert.equal(isInside('/a/bc', '/a/b'), false);
  assert.equal(isInside('/a', '/a/b'), false);
});

test('parseTrustedDirs: delimiter, new lines, ~ and relative paths', () => {
  assert.deepEqual(parseTrustedDirs('/a:~/b\n /c \nrel:', ':', '/home/u'), [
    '/a',
    '/home/u/b',
    '/c',
  ]);
  assert.deepEqual(parseTrustedDirs(undefined, ':', '/h'), []);
  assert.deepEqual(parseTrustedDirs('', ':', '/h'), []);
});

const cfg = (...rows: [string, string, string | null][]): string =>
  rows.map(([s, k, v]) => `${s}\0${v === null ? k : `${k}\n${v}`}\0`).join('');

test('parseConfigZ: scope, key, value and valueless keys', () => {
  assert.deepEqual(parseConfigZ(cfg(['local', 'core.bare', 'false'], ['local', 'x.y', null])), [
    { scope: 'local', key: 'core.bare', value: 'false' },
    { scope: 'local', key: 'x.y', value: null },
  ]);
  assert.deepEqual(parseConfigZ(cfg(['local', 'a.b', 'line1\nline2'])), [
    { scope: 'local', key: 'a.b', value: 'line1\nline2' },
  ]);
});

test('riskyConfigKeys: repository scopes only', () => {
  const entries = parseConfigZ(
    cfg(
      ['global', 'core.sshcommand', 'ssh -v'],
      ['local', 'filter.x.clean', 'touch PWNED'],
      ['worktree', 'core.sshcommand', 'evil'],
      ['local', 'core.hookspath', '.husky'],
      ['command', 'gpg.program', 'evil'],
    ),
  );
  assert.deepEqual(riskyConfigKeys(entries), ['core.sshcommand', 'filter.x.clean']);
});

test('riskyConfigKeys: covered keys', () => {
  const keys = [
    'filter.a.smudge',
    'filter.a.process',
    'core.gitproxy',
    'core.askpass',
    'core.worktree',
    'credential.helper',
    'credential.https://x.helper',
    'gpg.program',
    'gpg.ssh.program',
    'diff.external',
    'diff.png.textconv',
    'diff.png.command',
    'merge.x.driver',
    'remote.origin.uploadpack',
    'remote.origin.receivepack',
    'protocol.allow',
    'protocol.ext.allow',
    'uploadpack.packobjectshook',
    'core.alternaterefscommand',
  ];
  const entries = keys.map((key) => ({ scope: 'local', key, value: 'x' }));
  assert.deepEqual(riskyConfigKeys(entries), [...keys].sort());
});

test('riskyConfigKeys: boolean fsmonitor and standard git-lfs filters are allowed', () => {
  const entries = parseConfigZ(
    cfg(
      ['local', 'core.fsmonitor', 'true'],
      ['local', 'filter.lfs.clean', 'git-lfs clean -- %f'],
      ['local', 'filter.lfs.smudge', 'git-lfs smudge -- %f'],
      ['local', 'filter.lfs.process', 'git-lfs filter-process'],
      ['local', 'filter.lfs.required', 'true'],
      ['local', 'core.hookspath', '/x'],
    ),
  );
  assert.deepEqual(riskyConfigKeys(entries), []);
  const bad = parseConfigZ(
    cfg(['local', 'core.fsmonitor', './hook.sh'], ['local', 'filter.lfs.clean', 'evil']),
  );
  assert.deepEqual(riskyConfigKeys(bad), ['core.fsmonitor', 'filter.lfs.clean']);
});

test('parseWorktreesZ: bare, prunable and normal entries', () => {
  const out = [
    'worktree /p/.bare',
    'bare',
    '',
    'worktree /p/main',
    'HEAD abc',
    'branch refs/heads/main',
    '',
    'worktree /p/gone',
    'HEAD abc',
    'detached',
    'prunable gitdir file points to non-existent location',
    '',
    '',
  ].join('\0');
  assert.deepEqual(parseWorktreesZ(out), [
    { path: '/p/.bare', bare: true, prunable: false },
    { path: '/p/main', bare: false, prunable: false },
    { path: '/p/gone', bare: false, prunable: true },
  ]);
});

test('parseGitFile', () => {
  assert.equal(parseGitFile('gitdir: /p/.bare/worktrees/a\n'), '/p/.bare/worktrees/a');
  assert.equal(parseGitFile('gitdir: ../.git/worktrees/a'), '../.git/worktrees/a');
  assert.equal(parseGitFile('nonsense'), null);
});
