import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, test } from 'vitest';

import { clampDepth } from '../../src/core/git/args';
import type { RepoDir } from '../../src/core/git/types';

import {
  collectRepos,
  findRepos,
  repoLabel,
  repoStatus,
  trustTarget,
  vetRepo,
  worktreeCandidates,
} from '../../src/worker/scan';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'repo-deck-test-')));
afterAll(() => rmSync(base, { recursive: true, force: true }));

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
const sh = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });

const repo = (dir: string): string => {
  mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  sh(dir, 'add', '.');
  sh(dir, 'commit', '-q', '-m', 'init');
  return dir;
};

const filtered = (dir: string, marker: string): string => {
  repo(dir);
  writeFileSync(join(dir, '.gitattributes'), '* filter=x\n');
  sh(dir, 'add', '.');
  sh(dir, 'commit', '-q', '-m', 'attr');
  sh(dir, 'config', 'filter.x.clean', `touch ${marker}`);
  writeFileSync(join(dir, 'a.txt'), 'changed\n');
  return dir;
};

const vetted = async (dir: string): Promise<RepoDir> => {
  const v = await vetRepo(dir, [trusted]);
  assert.ok(v.ok);
  return v.value;
};

test('clean repository passes', async () => {
  const r = repo(join(trusted, 'clean'));
  assert.deepEqual(await vetRepo(r, [trusted]), { ok: true, value: r });
});

test('filter command is skipped and never runs', async () => {
  const marker = join(base, 'PWNED-filter');
  const r = filtered(join(trusted, 'filter'), marker);
  const v = await vetRepo(r, [trusted]);
  assert.deepEqual(v, { ok: false, error: { reason: 'risky-config', detail: 'filter.x.clean' } });
  assert.equal(existsSync(marker), false);
});

test('included config and config.worktree are checked', async () => {
  const inc = repo(join(trusted, 'include'));
  writeFileSync(join(outside, 'inc.cfg'), '[core]\n\tsshCommand = evil\n');
  sh(inc, 'config', 'include.path', join(outside, 'inc.cfg'));
  assert.deepEqual(await vetRepo(inc, [trusted]), {
    ok: false,
    error: { reason: 'risky-config', detail: 'core.sshcommand' },
  });

  const wt = repo(join(trusted, 'wtconfig'));
  sh(wt, 'config', 'extensions.worktreeConfig', 'true');
  sh(wt, 'config', '--worktree', 'gpg.program', 'evil');
  assert.deepEqual(await vetRepo(wt, [trusted]), {
    ok: false,
    error: { reason: 'risky-config', detail: 'gpg.program' },
  });
});

test('hooksPath and standard git-lfs filters are allowed', async () => {
  const r = repo(join(trusted, 'husky'));
  sh(r, 'config', 'core.hooksPath', '.husky');
  sh(r, 'config', 'filter.lfs.process', 'git-lfs filter-process');
  assert.deepEqual(await vetRepo(r, [trusted]), { ok: true, value: r });
});

test('repository outside the trusted folders is skipped', async () => {
  const r = repo(join(outside, 'plain'));
  assert.deepEqual(await vetRepo(r, [trusted]), {
    ok: false,
    error: { reason: 'outside-trusted', detail: '' },
  });
});

test('worktree whose git directory is outside is skipped', async () => {
  const main = repo(join(outside, 'main-for-wt'));
  const wt = join(trusted, 'linked');
  sh(main, 'worktree', 'add', '-q', wt, '-b', 'linked');
  const v = await vetRepo(wt, [trusted]);
  assert.equal(v.ok, false);
  assert.equal(!v.ok && v.error.reason, 'gitdir-outside');
  assert.deepEqual(await vetRepo(wt, [trusted, outside]), { ok: true, value: wt });
});

test('bare repository with worktrees', async () => {
  const src = repo(join(outside, 'src-for-bare'));
  const proj = join(trusted, 'proj');
  mkdirSync(proj);
  sh(proj, 'clone', '-q', '--bare', src, '.bare');
  sh(join(proj, '.bare'), 'worktree', 'add', '-q', '../main', 'main');
  sh(join(proj, '.bare'), 'worktree', 'add', '-q', '../feat', '-b', 'feat');
  const list = await worktreeCandidates(await vetted(join(proj, 'main')));
  assert.deepEqual(list.map((c) => c.name).sort(), ['feat', 'main']);
  for (const c of list) assert.deepEqual(await vetRepo(c.path, [trusted]), { ok: true, value: c.path });

  sh(join(proj, '.bare'), 'config', 'core.sshCommand', 'evil');
  assert.equal((await vetRepo(join(proj, 'feat'), [trusted])).ok, false);
});

test('clampDepth: default 3, range 0-6', () => {
  assert.equal(clampDepth(null), 3);
  assert.equal(clampDepth(undefined), 3);
  assert.equal(clampDepth(''), 3);
  assert.equal(clampDepth(1.5), 3);
  assert.equal(clampDepth(0), 0);
  assert.equal(clampDepth(9), 6);
  assert.equal(clampDepth('2'), 2);
});

test('dot folders: listed when they are a repository, never searched inside', async () => {
  const ws = join(trusted, 'dot-ws');
  const dot = repo(join(ws, '.claude'));
  const nested = repo(join(ws, 'changeGroup', '.notes'));
  repo(join(ws, '.claude', 'inner'));
  repo(join(ws, '.cache', 'pkg'));

  assert.deepEqual(await findRepos(ws, 3), [dot, nested].sort());
  assert.deepEqual(await findRepos(ws, 0), []);
});

test('nested repositories, bare containers and their worktrees', async () => {
  const ws = repo(join(trusted, 'ws'));
  const changeGroup = join(ws, 'projects');
  const api = repo(join(changeGroup, 'api'));
  repo(join(ws, 'node_modules', 'pkg'));
  repo(join(ws, 'a', 'b', 'c', 'd', 'too-deep'));

  const src = repo(join(outside, 'src-for-container'));
  const container = join(changeGroup, 'app');
  mkdirSync(container);
  sh(container, 'clone', '-q', '--bare', src, '.bare');
  writeFileSync(join(container, '.git'), 'gitdir: ./.bare\n');
  sh(container, 'worktree', 'add', '-q', 'main', 'main');
  sh(container, 'worktree', 'add', '-q', '.worktrees/topic', '-b', 'topic');
  const tools = repo(join(container, 'tools'));

  const main = join(container, 'main');
  const topic = join(container, '.worktrees', 'topic');
  assert.deepEqual(await findRepos(ws, 3), [ws, container, main, api, tools].sort());
  assert.deepEqual(await findRepos(ws, 1), [ws]);
  assert.deepEqual(await findRepos(ws, 0), [ws]);

  const { repos, skipped } = await collectRepos(ws, 3, { trusted: [trusted] });
  assert.deepEqual(repos.map((r) => r.path).sort(), [ws, main, api, tools, topic].sort());
  assert.deepEqual(skipped, []);
  assert.deepEqual(repos.map((r) => r.name).sort(), [
    'projects/api',
    'projects/app/.worktrees/topic',
    'projects/app/main',
    'projects/app/tools',
    'ws',
  ]);
});

test('repoLabel: relative inside the roots, folder name otherwise', () => {
  assert.equal(repoLabel(['/w'], '/w/a/b'), 'a/b');
  assert.equal(repoLabel(['/w'], '/w'), 'w');
  assert.equal(repoLabel(['/w', '/real/w'], '/real/w/x'), 'x');
  assert.equal(repoLabel(['/w'], '/other/wt'), 'wt');
  assert.equal(repoLabel(['/w'], '/wx/y'), 'y');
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
  const st = await repoStatus({ name: 'super', path: await vetted(sup) });
  assert.equal(st.error, undefined);
  assert.equal(existsSync(marker), false);
});

test('repoStatus: an unreadable repo carries only its name, path and error', async () => {
  // vetted first, then broken: repoStatus takes only vetted folders
  const dir = repo(join(trusted, 'broken'));
  const path = await vetted(dir);
  rmSync(join(dir, '.git'), { recursive: true });
  const st = await repoStatus({ name: 'plain', path });
  assert.deepEqual(Object.keys(st).sort(), ['error', 'name', 'path']);
  assert.equal(typeof st.error, 'string');
});

test('auto trust: workspace repo scanned without trusted folders, nested ones by depth', async () => {
  const ws = repo(join(outside, 'auto'));
  const kid = repo(join(ws, 'kid'));
  const deep = repo(join(ws, 'kid', 'deep'));
  assert.equal((await vetRepo(ws, [])).ok, false);
  assert.deepEqual(await vetRepo(ws, [], { auto: { root: ws, depth: 0 } }), { ok: true, value: ws });
  assert.equal((await vetRepo(kid, [], { auto: { root: ws, depth: 0 } })).ok, false);
  assert.deepEqual(await vetRepo(kid, [], { auto: { root: ws, depth: 1 } }), { ok: true, value: kid });
  assert.equal((await vetRepo(deep, [], { auto: { root: ws, depth: 1 } })).ok, false);
  const { repos, skipped } = await collectRepos(ws, 3, { trusted: [], auto: { root: ws, depth: 0 } });
  assert.deepEqual(
    repos.map((r) => r.path),
    [ws],
  );
  assert.deepEqual(
    skipped.map((r) => r.reason),
    ['outside-trusted', 'outside-trusted'],
  );
});

test('auto trust still skips risky config', async () => {
  const marker = join(base, 'auto-marker');
  const ws = filtered(join(outside, 'auto-risky'), marker);
  const v = await vetRepo(ws, [], { auto: { root: ws, depth: 0 } });
  assert.equal(v.ok, false);
  assert.equal(existsSync(marker), false);
});

test('trustTarget: real folder only, not root, home, relative or delimiter paths', async () => {
  assert.equal(await trustTarget(trusted), trusted);
  for (const bad of ['/', homedir(), 'rel/x', join(trusted, 'a:b'), join(trusted, 'missing'), 42])
    await assert.rejects(trustTarget(bad));
  writeFileSync(join(base, 'plain.txt'), '');
  await assert.rejects(trustTarget(join(base, 'plain.txt')));
});

test('symlinks: not followed while searching, and resolved before the trust check', async () => {
  const ws = join(trusted, 'link-ws');
  const api = repo(join(ws, 'api'));
  const away = repo(join(outside, 'linked-away'));
  symlinkSync(away, join(ws, 'away'));
  assert.deepEqual(await findRepos(ws, 3), [api]);

  assert.equal((await vetRepo(join(ws, 'away'), [trusted])).ok, false);
  const alias = join(outside, 'alias-of-api');
  symlinkSync(api, alias);
  assert.equal((await vetRepo(alias, [trusted])).ok, true);
});
