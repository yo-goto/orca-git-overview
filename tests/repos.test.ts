import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { repoStatus, vetRepo } from '../src/worker';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'git-overview-test-')));
after(() => rmSync(base, { recursive: true, force: true }));

const trusted = join(base, 'trusted');
const outside = join(base, 'outside');
mkdirSync(trusted);
mkdirSync(outside);

const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
};
const sh = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });

function repo(dir: string): string {
  mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  sh(dir, 'add', '.');
  sh(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

test('clean repository passes', async () => {
  const r = repo(join(trusted, 'clean'));
  assert.deepEqual(await vetRepo(r, [trusted]), { ok: true });
});

test('repository outside the trusted folders is skipped', async () => {
  const r = repo(join(outside, 'plain'));
  assert.deepEqual(await vetRepo(r, [trusted]), {
    ok: false,
    reason: 'outside-trusted',
    detail: '',
  });
});

test('worktree whose git directory is outside is skipped', async () => {
  const main = repo(join(outside, 'main-for-wt'));
  const wt = join(trusted, 'linked');
  sh(main, 'worktree', 'add', '-q', wt, '-b', 'linked');
  const v = await vetRepo(wt, [trusted]);
  assert.equal(v.ok, false);
  assert.equal(!v.ok && v.reason, 'gitdir-outside');
  assert.deepEqual(await vetRepo(wt, [trusted, outside]), { ok: true });
});

test('status does not enter submodules', async () => {
  const marker = join(base, 'PWNED-submodule');
  const sub = repo(join(outside, 'sub-src'));
  writeFileSync(join(sub, '.gitattributes'), '* filter=x\n');
  sh(sub, 'add', '.');
  sh(sub, 'commit', '-q', '-m', 'attr');
  const sup = repo(join(trusted, 'super'));
  sh(sup, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub, 'sub');
  sh(sup, 'commit', '-q', '-m', 'sub');
  sh(join(sup, 'sub'), 'config', 'filter.x.clean', `touch ${marker}`);
  writeFileSync(join(sup, 'sub', 'a.txt'), 'dirty\n');
  assert.deepEqual(await vetRepo(sup, [trusted]), { ok: true });
  const st = await repoStatus({ name: 'super', path: sup });
  assert.equal(st.error, undefined);
  assert.equal(existsSync(marker), false);
});
