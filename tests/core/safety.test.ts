import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  appendTrustedDir,
  autoTrusts,
  isInside,
  parseAutoTrust,
  parseConfigZ,
  parseGitFile,
  parseTrustedDirs,
  parseWorktreesZ,
  riskyConfigKeys,
} from '../../src/core/git/safety';

test('isInside: same folder and children only', () => {
  assert.equal(isInside('/a/b', '/a/b'), true);
  assert.equal(isInside('/a/b/c', '/a/b/'), true);
  assert.equal(isInside('/a/bc', '/a/b'), false);
  assert.equal(isInside('/a', '/a/b'), false);
});

test('isInside: the filesystem root contains every absolute path only', () => {
  assert.equal(isInside('/a', '/'), true);
  assert.equal(isInside('a/', '/'), false);
});

test('isInside: a backslash also separates folders', () => {
  assert.equal(isInside('C:\\a\\b', 'C:\\a'), true);
  assert.equal(isInside('C:\\ab', 'C:\\a'), false);
});

const parseCases: [string, string, string[]][] = [
  ['one path per line', '/a\n/b\n/c', ['/a', '/b', '/c']],
  ['trailing new line', '/a\n/b\n', ['/a', '/b']],
  ['blank lines', '\n/a\n\n\n/b\n\n', ['/a', '/b']],
  ['CRLF line endings', '/a\r\n/b\r\n', ['/a', '/b']],
  ['spaces and tabs around lines', '  /a  \n\t/b\t', ['/a', '/b']],
  ['~ on each line', '~/a\n~\n/b', ['/home/u/a', '/home/u', '/b']],
  ['colon-separated on one line', '/a:/b:/c', ['/a', '/b', '/c']],
  ['colons and new lines mixed', '/a:/b\n/c\n/d:/e', ['/a', '/b', '/c', '/d', '/e']],
  ['empty segments between colons', '/a::/b:', ['/a', '/b']],
  ['relative and bare-name lines dropped', 'rel\n./x\n/a\nfoo/bar', ['/a']],
  ['spaces inside a path kept', '/my dir/a\n/b', ['/my dir/a', '/b']],
];

for (const [name, raw, want] of parseCases)
  test(`parseTrustedDirs: ${name}`, () => {
    assert.deepEqual(parseTrustedDirs(raw, ':', '/home/u'), want);
  });

test('parseTrustedDirs: Windows paths split on ; and new lines', () => {
  assert.deepEqual(parseTrustedDirs('C:\\a;D:/b\r\nE:\\c', ';', 'C:\\Users\\u'), ['C:\\a', 'D:/b', 'E:\\c']);
});

test('parseTrustedDirs: a drive letter inside a relative path does not make it absolute', () => {
  assert.deepEqual(parseTrustedDirs('prefixC:/dir;./D:/dir;rel\\E:\\dir;C:/ok', ';', 'C:/Users/u'), ['C:/ok']);
});

test('parseTrustedDirs: empty, blank or non-string values', () => {
  for (const raw of [undefined, null, 42, '', '\n\n', '  \r\n  '])
    assert.deepEqual(parseTrustedDirs(raw, ':', '/h'), []);
});

test('parseAutoTrust: root by default, children is one level, off disables', () => {
  assert.equal(parseAutoTrust(undefined), 0);
  assert.equal(parseAutoTrust('root'), 0);
  assert.equal(parseAutoTrust('children'), 1);
  assert.equal(parseAutoTrust('off'), undefined);
});

test('autoTrusts: workspace folder, and direct children only at depth 1', () => {
  const root = { root: '/w/', depth: 0 };
  assert.equal(autoTrusts(root, '/w'), true);
  assert.equal(autoTrusts(root, '/w/a'), false);
  const kids = { root: '/w', depth: 1 };
  assert.equal(autoTrusts(kids, '/w'), true);
  assert.equal(autoTrusts(kids, '/w/a'), true);
  assert.equal(autoTrusts(kids, '/w/a/b'), false);
  assert.equal(autoTrusts(kids, '/wx'), false);
  assert.equal(autoTrusts(undefined, '/w'), false);
});

const appendCases: [string, string, string][] = [
  ['empty value', '', '/n'],
  ['blank value', ' \n\r\n ', '/n'],
  ['one path', '/a', '/a\n/n'],
  ['one path per line', '/a\n/b', '/a\n/b\n/n'],
  ['trailing new line', '/a\n/b\n', '/a\n/b\n/n'],
  ['blank lines dropped', '\n/a\n\n/b\n\n', '/a\n/b\n/n'],
  ['CRLF line endings', '/a\r\n/b\r\n', '/a\n/b\n/n'],
  ['spaces around lines', '  /a \n\t/b\t', '/a\n/b\n/n'],
  ['colon-separated rewritten one per line', '/a:/b', '/a\n/b\n/n'],
  ['colons and new lines mixed', '/a:/b\n/c', '/a\n/b\n/c\n/n'],
  ['~ kept as written', '~/a\n~', '~/a\n~\n/n'],
  ['spaces inside a path kept', '/my dir', '/my dir\n/n'],
];

for (const [name, raw, want] of appendCases)
  test(`appendTrustedDir: ${name}`, () => {
    assert.equal(appendTrustedDir(raw, '/n', ':'), want);
  });

test('appendTrustedDir: result reads back as the same folders plus the new one', () => {
  for (const [, raw] of appendCases) {
    const before = parseTrustedDirs(raw, ':', '/home/u');
    assert.deepEqual(parseTrustedDirs(appendTrustedDir(raw, '/n', ':'), ':', '/home/u'), [...before, '/n']);
  }
});

const cfg = (...rows: [string, string, string | undefined][]): string =>
  rows.map(([s, k, v]) => `${s}\0${v === undefined ? k : `${k}\n${v}`}\0`).join('');

test('parseConfigZ: scope, key, value and valueless keys', () => {
  assert.deepEqual(parseConfigZ(cfg(['local', 'core.bare', 'false'], ['local', 'x.y', undefined])), [
    { scope: 'local', key: 'core.bare', value: 'false' },
    { scope: 'local', key: 'x.y', value: undefined },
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
  const bad = parseConfigZ(cfg(['local', 'core.fsmonitor', './hook.sh'], ['local', 'filter.lfs.clean', 'evil']));
  assert.deepEqual(riskyConfigKeys(bad), ['core.fsmonitor', 'filter.lfs.clean']);
});

test('riskyConfigKeys: fsmonitor boolean values are case insensitive', () => {
  const values = ['TRUE', 'FALSE', 'YES', 'NO', 'ON', 'OFF', 'True', 'False'];
  const entries = values.map((value) => ({ scope: 'local', key: 'core.fsmonitor', value }));
  assert.deepEqual(riskyConfigKeys(entries), []);
});

test('riskyConfigKeys: keys that only resemble a risky key are allowed', () => {
  const keys = [
    'filter.a.clean',
    'core.sshcommand',
    'credential.helper',
    'gpg.program',
    'diff.external',
    'diff.a.textconv',
    'merge.a.driver',
    'remote.a.uploadpack',
    'protocol.allow',
    'uploadpack.packobjectshook',
  ].flatMap((key) => [`x${key}`, `${key}x`]);
  const entries = keys.map((key) => ({ scope: 'local', key, value: 'x' }));
  assert.deepEqual(riskyConfigKeys(entries), []);
});

test('riskyConfigKeys: fsmonitor without a value means true', () => {
  assert.deepEqual(riskyConfigKeys(parseConfigZ('local\0core.fsmonitor\0')), []);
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
    { path: '/p/.bare', bare: true, prunable: false, branch: undefined },
    { path: '/p/main', bare: false, prunable: false, branch: 'main' },
    { path: '/p/gone', bare: false, prunable: true, branch: undefined },
  ]);
});

test('parseGitFile', () => {
  assert.equal(parseGitFile('gitdir: /p/.bare/worktrees/a\n'), '/p/.bare/worktrees/a');
  assert.equal(parseGitFile('gitdir: ../.git/worktrees/a'), '../.git/worktrees/a');
  assert.equal(parseGitFile('nonsense'), undefined);
  assert.equal(parseGitFile('not a gitdir: /x'), undefined);
});
