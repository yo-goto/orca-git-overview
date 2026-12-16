import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { mockHost, mountWorker } from 'orca/testing';
import { afterAll, test, vi } from 'vitest';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'repo-deck-git-env-')));
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

// A `git` ahead of the real one on PATH: it records what each call was given, then runs the real git.
const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
const log = join(base, 'calls.log');
const bin = join(base, 'bin');
mkdirSync(bin);
writeFileSync(
  join(bin, 'git'),
  `#!/bin/sh\nprintf '%s\\t%s\\t%s\\n' "$GIT_OPTIONAL_LOCKS" "$GIT_CEILING_DIRECTORIES" "$*" >> '${log}'\nexec '${realGit}' "$@"\n`,
);
chmodSync(join(bin, 'git'), 0o755);

Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
  PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`,
});
vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
const worker = await import('../../src/worker/main');

type GitCall = { readonly locks: string; readonly ceiling: string; readonly args: string };
const calls = (): GitCall[] =>
  readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [locks = '', ceiling = '', args = ''] = line.split('\t');
      return { locks, ceiling, args };
    });

test('reads switch off what a repository could run, explicit actions keep hooks and global config', async () => {
  const ws = join(base, 'ws');
  mkdirSync(ws);
  const git = (...args: string[]): string => execFileSync(realGit, args, { cwd: ws, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(ws, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-q', '-m', 'init');
  writeFileSync(join(ws, 'a.txt'), 'b\n');

  const host = mockHost({
    settings: { trustedDirs: base },
    results: {
      'workspace.readContext': { workspaceId: 'w1', displayName: 'ws', branch: 'main', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'folder', name: 'ws', path: ws, branch: 'main', hostId: 'local' }],
        truncated: false,
      },
      'statusBar.update': { ok: true },
    },
  });
  const w = await mountWorker(worker, { host });
  await w.request('repos.list');
  await w.request('repo.files', { path: ws });
  await w.request('repo.graph', { path: ws, limit: 10, remotes: true });
  await w.request('file.diff', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });

  const reads = calls();
  assert.ok(reads.length >= 4);
  for (const { locks, ceiling, args } of reads) {
    assert.equal(locks, '0', args);
    assert.equal(ceiling, dirname(ws), args);
    assert.match(args, /-c core\.fsmonitor=false -c color\.ui=never/);
    if (args.includes('config --list')) continue;
    assert.match(args, /-c core\.hooksPath=\/dev\/null -c log\.showSignature=false/, args);
  }

  rmSync(log);
  await w.request('file.stage', { path: ws, files: ['a.txt'], op: 'stage' });
  await w.request('repo.commit', { path: ws, message: 'b' });
  const writes = calls().filter((c) => / (add|commit) /.test(` ${c.args} `));
  assert.equal(writes.length, 2);
  for (const { args } of writes) assert.doesNotMatch(args, /core\.hooksPath|log\.showSignature/);
});
