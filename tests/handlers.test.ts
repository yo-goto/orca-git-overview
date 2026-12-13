import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, mock, test } from 'node:test';
import { mockHost, mountWorker } from 'orca/testing';

Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
});
mock.timers.enable({ apis: ['setInterval'] });
const worker = await import('../worker/main');

const base = realpathSync(mkdtempSync(join(tmpdir(), 'repo-deck-handlers-')));
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

const git = (cwd: string, ...args: string[]): string => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const write = (dir: string, file: string, text: string): void => {
  writeFileSync(join(dir, file), text);
};

const repo = (dir: string): string => {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  write(dir, 'a.txt', 'a\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
};

let seq = 0;
const folder = (): string => {
  const dir = join(base, `case-${++seq}`);
  mkdirSync(dir);
  return dir;
};

const mount = async (ws: string, settings: Record<string, string> = {}) => {
  const host = mockHost({
    settings: { trustedDirs: base, ...settings },
    results: {
      'workspace.readContext': { workspaceId: 'w1', displayName: 'ws', branch: 'main', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'folder', name: 'ws', path: ws, branch: 'main', hostId: 'local' }],
        truncated: false,
      },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true },
      'editor.open': { opened: true },
      'agents.list': {
        agents: [{ terminalId: 't1', title: null, agent: 'claude', state: 'done', stateStartedAt: 0 }],
      },
      'terminal.sendText': { accepted: true },
    },
  });
  return mountWorker(worker, { host });
};

const staged = (dir: string): string[] => git(dir, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);

test('write requests refuse a repository the scan did not accept, and leave it untouched', async () => {
  const ws = repo(join(folder(), 'ws'));
  const other = repo(join(folder(), 'other'));
  git(other, 'branch', 'feature');
  write(other, 'a.txt', 'changed\n');
  const w = await mount(ws);

  const refused = /invalid repository/;
  await assert.rejects(w.request('file.stage', { path: other, files: ['a.txt'], op: 'stage' }), refused);
  await assert.rejects(w.request('repo.commit', { path: other, message: 'x' }), refused);
  await assert.rejects(w.request('repo.switch', { path: other, branch: 'feature', remote: false }), refused);
  await assert.rejects(w.request('repo.fetch', { path: other }), refused);
  await assert.rejects(w.request('file.discard', { path: other, files: ['a.txt'], group: 'unstaged' }), refused);
  await assert.rejects(w.request('file.create', { path: other, file: 'new.txt', kind: 'file' }), refused);
  await assert.rejects(w.request('file.trash', { path: other, file: 'a.txt' }), refused);
  assert.equal(existsSync(join(other, 'a.txt')), true);
  assert.equal(existsSync(join(other, 'new.txt')), false);

  assert.deepEqual(staged(other), []);
  assert.equal(git(other, 'branch', '--show-current'), 'main');

  write(ws, 'b.txt', 'b\n');
  assert.deepEqual(await w.request('file.stage', { path: ws, files: ['b.txt'], op: 'stage' }), { ok: true });
});

test('file.stage: stages and unstages exactly the named files, never as pathspecs', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, '*.txt', 'literal\n');
  write(ws, 'b.txt', 'b\n');
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.stage', { path: ws, files: ['*.txt'], op: 'stage' }), { ok: true });
  assert.deepEqual(staged(ws), ['*.txt']);

  git(ws, 'add', 'b.txt');
  assert.deepEqual(await w.request('file.stage', { path: ws, files: ['*.txt'], op: 'unstage' }), { ok: true });
  assert.deepEqual(staged(ws), ['b.txt']);
});

test('file.stage: stages a deletion', async () => {
  const ws = repo(join(folder(), 'ws'));
  rmSync(join(ws, 'a.txt'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.stage', { path: ws, files: ['a.txt'], op: 'stage' }), { ok: true });
  assert.equal(git(ws, 'diff', '--cached', '--name-status'), 'D\ta.txt');
});

test('file.stage: refuses paths that leave the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(root, join(ws, 'link'));
  const w = await mount(ws);

  await assert.rejects(w.request('file.stage', { path: ws, files: ['../secret.txt'], op: 'stage' }), /invalid path/);
  await assert.rejects(
    w.request('file.stage', { path: ws, files: ['link/secret.txt'], op: 'stage' }),
    /outside the repository/,
  );
  assert.deepEqual(staged(ws), []);
});

test('file.create: creates an empty file or a folder, with the folders in between', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.create', { path: ws, file: 'src/lib/new.ts', kind: 'file' }), { ok: true });
  assert.equal(readFileSync(join(ws, 'src/lib/new.ts'), 'utf8'), '');
  assert.deepEqual(await w.request('file.create', { path: ws, file: 'docs/notes', kind: 'dir' }), { ok: true });
  const tree = await w.request('repo.tree', { path: ws });
  assert.deepEqual([...tree.paths].sort(), ['a.txt', 'src/lib/new.ts']);
  assert.deepEqual(tree.dirs, ['docs/']);
});

test('file.create: never overwrites what is already there', async () => {
  const ws = repo(join(folder(), 'ws'));
  mkdirSync(join(ws, 'docs'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.create', { path: ws, file: 'a.txt', kind: 'file' }), {
    ok: false,
    error: 'a.txt already exists',
  });
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'a\n');
  assert.deepEqual(await w.request('file.create', { path: ws, file: 'docs', kind: 'dir' }), {
    ok: false,
    error: 'docs already exists',
  });
});

test('file.create: refuses paths that leave the repository or enter .git', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  symlinkSync(root, join(ws, 'link'));
  const w = await mount(ws);

  await assert.rejects(w.request('file.create', { path: ws, file: '../out.txt', kind: 'file' }), /invalid path/);
  await assert.rejects(w.request('file.create', { path: ws, file: '/tmp/out.txt', kind: 'file' }), /invalid path/);
  await assert.rejects(w.request('file.create', { path: ws, file: '.git/hooks/x', kind: 'file' }), /invalid path/);
  await assert.rejects(
    w.request('file.create', { path: ws, file: 'link/sub/out.txt', kind: 'file' }),
    /outside the repository/,
  );
  await assert.rejects(w.request('file.create', { path: ws, file: 'link/out', kind: 'dir' }), /outside the repository/);
  assert.equal(existsSync(join(root, 'out.txt')), false);
  assert.equal(existsSync(join(root, 'sub')), false);
  assert.equal(existsSync(join(root, 'out')), false);
  assert.equal(existsSync(join(ws, '.git/hooks/x')), false);
});

const trashed: string[] = [];
const trashLike = async (path: string): Promise<void> => {
  trashed.push(path);
  rmSync(path, { recursive: true });
};
worker.system.trash = trashLike;

test('file.trash: moves a file or a folder to the Trash', async () => {
  const ws = repo(join(folder(), 'ws'));
  mkdirSync(join(ws, 'docs/sub'), { recursive: true });
  write(ws, 'docs/sub/n.md', 'n\n');
  const w = await mount(ws);
  trashed.length = 0;

  assert.deepEqual(await w.request('file.trash', { path: ws, file: 'a.txt' }), { ok: true });
  assert.deepEqual(await w.request('file.trash', { path: ws, file: 'docs' }), { ok: true });
  assert.deepEqual(trashed, [join(ws, 'a.txt'), join(ws, 'docs')]);
  assert.equal(existsSync(join(ws, 'docs')), false);
});

test('file.trash: a symlink goes to the Trash itself, never what it points to', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(join(root, 'secret.txt'), join(ws, 'link'));
  const w = await mount(ws);
  trashed.length = 0;

  assert.deepEqual(await w.request('file.trash', { path: ws, file: 'link' }), { ok: true });
  assert.deepEqual(trashed, [join(ws, 'link')]);
  assert.equal(readFileSync(join(root, 'secret.txt'), 'utf8'), 's\n');
});

test('file.trash: refuses paths that leave the repository or enter .git', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(root, join(ws, 'link'));
  const w = await mount(ws);
  trashed.length = 0;

  await assert.rejects(w.request('file.trash', { path: ws, file: '../secret.txt' }), /invalid path/);
  await assert.rejects(w.request('file.trash', { path: ws, file: '.git' }), /invalid path/);
  await assert.rejects(w.request('file.trash', { path: ws, file: '.git/config' }), /invalid path/);
  await assert.rejects(w.request('file.trash', { path: ws, file: 'link/secret.txt' }), /outside the repository/);
  assert.deepEqual(trashed, []);
  assert.equal(existsSync(join(root, 'secret.txt')), true);
});

test('file.trash: says when the file is gone or there is no Trash', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.trash', { path: ws, file: 'gone.txt' }), {
    ok: false,
    error: 'gone.txt no longer exists',
  });
  worker.system.trash = () =>
    Promise.reject(Object.assign(new Error('spawn /usr/bin/trash ENOENT'), { code: 'ENOENT' }));
  try {
    assert.deepEqual(await w.request('file.trash', { path: ws, file: 'a.txt' }), {
      ok: false,
      error: 'Moving to the Trash is not available on this system',
    });
  } finally {
    worker.system.trash = trashLike;
  }
  assert.equal(existsSync(join(ws, 'a.txt')), true);
});

test('file.discard: restores the working tree from the index, keeping the staged change', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'staged\n');
  git(ws, 'add', 'a.txt');
  write(ws, 'a.txt', 'unstaged\n');
  write(ws, '*.txt', 'x\n');
  git(ws, 'add', ':(literal)*.txt');
  write(ws, '*.txt', 'y\n');
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['a.txt'], group: 'unstaged' }), { ok: true });
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'staged\n');
  assert.deepEqual(staged(ws), ['*.txt', 'a.txt']);
  assert.equal(readFileSync(join(ws, '*.txt'), 'utf8'), 'y\n');
});

test('file.discard: brings back a deleted file', async () => {
  const ws = repo(join(folder(), 'ws'));
  rmSync(join(ws, 'a.txt'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['a.txt'], group: 'unstaged' }), { ok: true });
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'a\n');
});

test('file.discard: deletes exactly the named untracked file, never tracked or ignored ones', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, '.gitignore', 'secret.env\n');
  git(ws, 'add', '.gitignore');
  git(ws, 'commit', '-q', '-m', 'ignore');
  write(ws, '*.txt', 'x\n');
  write(ws, 'b.txt', 'b\n');
  write(ws, 'secret.env', 's\n');
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['*.txt'], group: 'untracked' }), { ok: true });
  assert.equal(existsSync(join(ws, '*.txt')), false);
  assert.equal(existsSync(join(ws, 'b.txt')), true);

  await w.request('file.discard', { path: ws, files: ['secret.env'], group: 'untracked' });
  await w.request('file.discard', { path: ws, files: ['a.txt'], group: 'untracked' });
  assert.equal(existsSync(join(ws, 'secret.env')), true);
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'changed\n');
});

test('file.discard: discards several files of a folder at once', async () => {
  const ws = repo(join(folder(), 'ws'));
  mkdirSync(join(ws, 'src'));
  write(ws, 'src/b.txt', 'b\n');
  write(ws, 'src/c.txt', 'c\n');
  git(ws, 'add', '.');
  git(ws, 'commit', '-q', '-m', 'src');
  write(ws, 'src/b.txt', 'B\n');
  write(ws, 'src/c.txt', 'C\n');
  write(ws, 'src/new.txt', 'n\n');
  write(ws, 'src/keep.txt', 'k\n');
  const w = await mount(ws);

  const files = ['src/b.txt', 'src/c.txt'];
  assert.deepEqual(await w.request('file.discard', { path: ws, files, group: 'unstaged' }), { ok: true });
  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['src/new.txt'], group: 'untracked' }), {
    ok: true,
  });
  assert.equal(git(ws, 'status', '--porcelain'), '?? src/keep.txt');
});

test('file.discard: refuses other groups and paths that leave the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(root, join(ws, 'link'));
  write(ws, 'a.txt', 'changed\n');
  git(ws, 'add', 'a.txt');
  const w = await mount(ws);

  await assert.rejects(w.request('file.discard', { path: ws, files: ['a.txt'], group: 'staged' }), /invalid operation/);
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['a.txt'], group: 'conflict' }),
    /invalid operation/,
  );
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['../secret.txt'], group: 'untracked' }),
    /invalid path/,
  );
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['link/secret.txt'], group: 'untracked' }),
    /outside the repository/,
  );
  assert.equal(existsSync(join(root, 'secret.txt')), true);
  assert.deepEqual(staged(ws), ['a.txt']);
});

test('repo.tree: lists empty folders apart from the files, but not ignored ones', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, '.gitignore', 'build/\n');
  for (const d of ['empty', 'nest/deep/er', 'build/out', 'src/fresh', 'withfile'])
    mkdirSync(join(ws, d), { recursive: true });
  write(ws, 'src/fresh/new.ts', 'x\n');
  write(ws, 'withfile/a.md', 'a\n');
  const w = await mount(ws);

  const tree = (await w.request('repo.tree', { path: ws })) as { paths: string[]; dirs: string[]; total: number };
  assert.deepEqual(new Set(tree.paths), new Set(['.gitignore', 'a.txt', 'src/fresh/new.ts', 'withfile/a.md']));
  assert.deepEqual(tree.dirs.sort(), ['empty/', 'nest/']);
});

test('repo.commit: commits only what is staged, keeping a message that looks like an option', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  write(ws, 'b.txt', 'b\n');
  git(ws, 'add', 'b.txt');
  const w = await mount(ws);

  assert.deepEqual(await w.request('repo.commit', { path: ws, message: '  --amend  ' }), { ok: true });
  assert.equal(git(ws, 'log', '--format=%s'), '--amend\ninit');
  assert.equal(git(ws, 'show', '--name-only', '--format='), 'b.txt');
  assert.equal(git(ws, 'diff', '--name-only'), 'a.txt');
});

test('repo.commit: a blank message commits nothing', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'b.txt', 'b\n');
  git(ws, 'add', '.');
  const w = await mount(ws);

  const res = await w.request('repo.commit', { path: ws, message: ' \n ' });
  assert.equal(res.ok, false);
  assert.equal(git(ws, 'log', '--format=%s'), 'init');
});

test('repo.commit: runs the repository hooks and reports their refusal', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, '.git/hooks/pre-commit', '#!/bin/sh\necho "error: blocked by hook" >&2\nexit 1\n');
  execFileSync('chmod', ['+x', join(ws, '.git/hooks/pre-commit')]);
  write(ws, 'b.txt', 'b\n');
  git(ws, 'add', '.');
  const w = await mount(ws);

  assert.deepEqual(await w.request('repo.commit', { path: ws, message: 'x' }), { ok: false, error: 'blocked by hook' });
  assert.equal(git(ws, 'log', '--format=%s'), 'init');
});

const until = async (done: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(done(), 'timed out');
};

test('repo.status: reads one repository as the scan does, and refuses one the scan did not accept', async () => {
  const ws = folder();
  const api = repo(join(ws, 'api'));
  repo(join(ws, 'web'));
  const other = repo(join(folder(), 'other'));
  const w = await mount(ws);
  await w.request('repos.list');
  write(api, 'b.txt', 'b\n');
  git(api, 'add', 'b.txt');
  write(api, 'a.txt', 'changed\n');

  const one = await w.request('repo.status', { path: api });
  const scan = await w.request('repos.list');
  assert.deepEqual(
    one,
    scan.repos.find((r) => r.path === api),
  );
  assert.equal(one.error === undefined && one.staged, 1);
  await assert.rejects(w.request('repo.status', { path: other }), /invalid repository/);
});

test('a commit followed by repo.status updates the status bar as a rescan would, without rescanning', async () => {
  const ws = folder();
  const api = repo(join(ws, 'api'));
  repo(join(ws, 'web'));
  write(api, 'b.txt', 'b\n');
  git(api, 'add', 'b.txt');
  const w = await mount(ws);
  const shown = () => w.host.callsOf('statusBar.update');
  await w.request('repos.list');
  await until(() => shown().length >= 2);
  const dirty = shown().at(-1);
  const scans = w.host.callsOf('workspace.list').length;

  assert.deepEqual(await w.request('repo.commit', { path: api, message: 'add b' }), { ok: true });
  const count = shown().length;
  await w.request('repo.status', { path: api });
  await until(() => shown().length > count);
  const afterCommit = shown().at(-1);
  assert.equal(w.host.callsOf('workspace.list').length, scans, 'no rescan');
  assert.notDeepEqual(afterCommit, dirty);

  await w.request('repos.list');
  await until(() => shown().length > count + 1);
  assert.deepEqual(afterCommit, shown().at(-1));
});

test('repo.switch: switches, but never over local changes that would be lost', async () => {
  const ws = repo(join(folder(), 'ws'));
  git(ws, 'switch', '-q', '-c', 'feature');
  write(ws, 'a.txt', 'feature\n');
  git(ws, 'commit', '-q', '-am', 'feature');
  git(ws, 'switch', '-q', 'main');
  const w = await mount(ws);

  write(ws, 'a.txt', 'local work\n');
  const refused = await w.request('repo.switch', { path: ws, branch: 'feature', remote: false });
  assert.equal(refused.ok, false);
  assert.equal(git(ws, 'branch', '--show-current'), 'main');
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'local work\n');

  git(ws, 'checkout', '-q', '--', 'a.txt');
  assert.equal((await w.request('repo.switch', { path: ws, branch: 'feature', remote: false })).ok, true);
  assert.equal(git(ws, 'branch', '--show-current'), 'feature');
});

test('repo.switch: a branch name is never read as an option', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);

  const res = await w.request('repo.switch', { path: ws, branch: '--detach', remote: false });
  assert.equal(res.ok, false);
  assert.equal(git(ws, 'branch', '--show-current'), 'main');
});

test('repo.fetch and a remote switch: updates remote branches without tags, then tracks one', async () => {
  const root = folder();
  const origin = repo(join(root, 'origin'));
  const ws = join(root, 'ws');
  git(root, 'clone', '-q', origin, ws);
  git(origin, 'branch', 'topic');
  git(origin, 'tag', 'v1');
  const w = await mount(ws);

  assert.deepEqual(await w.request('repo.fetch', { path: ws }), { ok: true });
  assert.equal(git(ws, 'rev-parse', 'origin/topic'), git(origin, 'rev-parse', 'topic'));
  assert.equal(git(ws, 'tag'), '');

  assert.equal((await w.request('repo.switch', { path: ws, branch: 'origin/topic', remote: true })).ok, true);
  assert.equal(git(ws, 'rev-parse', '--abbrev-ref', 'HEAD', 'topic@{upstream}'), 'topic\norigin/topic');

  rmSync(origin, { recursive: true, force: true });
  assert.equal((await w.request('repo.fetch', { path: ws })).ok, false);
});

test('repo.branches and repo.switch: a remote branch keeps its full name', async () => {
  const root = folder();
  const origin = repo(join(root, 'origin'));
  git(origin, 'branch', 'x/HEAD');
  git(origin, 'branch', 'topic');
  const ws = join(root, 'ws');
  git(root, 'clone', '-q', origin, ws);
  // local branches that make the short names of the remote ones ambiguous
  git(ws, 'branch', 'origin/topic');
  const w = await mount(ws);

  const { branches } = await w.request('repo.branches', { path: ws });
  assert.deepEqual(
    branches
      .filter((b) => b.remote)
      .map((b) => b.name)
      .sort(),
    ['origin/main', 'origin/topic', 'origin/x/HEAD'],
  );

  for (const [name, local] of [
    ['origin/x/HEAD', 'x/HEAD'],
    ['origin/topic', 'topic'],
  ] as const) {
    assert.equal((await w.request('repo.switch', { path: ws, branch: name, remote: true })).ok, true);
    assert.equal(git(ws, 'branch', '--show-current'), local);
    assert.equal(git(ws, 'rev-parse', '--symbolic-full-name', '@{upstream}'), `refs/remotes/${name}`);
  }
});

test('repo.graph: the current branch lists only the history of HEAD, also when detached', async () => {
  const ws = repo(join(folder(), 'ws'));
  git(ws, 'switch', '-q', '-c', 'side');
  write(ws, 'a.txt', 'side\n');
  git(ws, 'commit', '-q', '-am', 'side');
  git(ws, 'switch', '-q', 'main');
  write(ws, 'a.txt', 'main\n');
  git(ws, 'commit', '-q', '-am', 'main');
  const w = await mount(ws);
  const subjects = async () =>
    (await w.request('repo.graph', { path: ws, limit: 50, remotes: false, branch: 'HEAD' })).commits.map(
      (c) => c.subject,
    );
  assert.deepEqual(await subjects(), ['main', 'init']);
  git(ws, 'switch', '-q', '--detach', 'side');
  assert.deepEqual(await subjects(), ['side', 'init']);
});

test('trust.add: appends a folder once, and refuses the home folder', async () => {
  const root = folder();
  const w = await mount(root, { trustedDirs: '' });

  assert.deepEqual(await w.request('trust.add', { path: root }), { ok: true });
  assert.deepEqual(await w.request('trust.add', { path: root }), { ok: true });
  assert.equal(w.host.data().settings.trustedDirs, root);

  assert.equal((await w.request('trust.add', { path: homedir() })).ok, false);
  assert.equal(w.host.data().settings.trustedDirs, root);
});

test('repos.list: scans the workspace, also when its only repository is in a dot folder', async () => {
  const root = folder();
  const ws = join(root, 'ws');
  const dot = repo(join(ws, '.claude'));
  const fallback = join(root, 'fallback');
  repo(join(fallback, 'api'));
  const w = await mount(ws, { rootDir: fallback });

  const res = await w.request('repos.list');
  assert.equal(res.workspacePath, ws);
  assert.deepEqual(
    res.repos.map((r) => r.path),
    [dot],
  );
});

test('repos.list: a workspace without repositories falls back to the container folder', async () => {
  const root = folder();
  const ws = join(root, 'ws');
  mkdirSync(ws);
  const fallback = join(root, 'fallback');
  const api = repo(join(fallback, 'api'));
  const w = await mount(ws, { rootDir: fallback });

  const res = await w.request('repos.list');
  assert.equal(res.root, fallback);
  assert.deepEqual(
    res.repos.map((r) => r.path),
    [api],
  );
});

test('repos.list: says why nothing is scanned', async () => {
  const ws = folder();
  repo(join(ws, 'api'));

  const none = await mount(ws, { trustedDirs: '', autoTrustWorkspace: 'off' });
  assert.equal((await none.request('repos.list')).blocked, 'no-trusted-dirs');

  const elsewhere = await mount(ws, { trustedDirs: folder(), autoTrustWorkspace: 'off' });
  assert.equal((await elsewhere.request('repos.list')).blocked, 'root-untrusted');
});

test('file.diff.open: writes a preview that git ignores and opens it', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', group: 'unstaged' });
  assert.deepEqual(res, { opened: true });
  const preview = JSON.parse(readFileSync(join(ws, '.repo-deck', 'a.txt.gitdiff'), 'utf8'));
  assert.match(preview.diff, /^\+changed$/m);
  assert.equal('lang' in preview, false);
  assert.equal(git(ws, 'status', '--porcelain'), 'M a.txt');
  assert.deepEqual(w.host.callsOf('editor.open'), [{ workspaceId: 'w1', path: '.repo-deck/a.txt.gitdiff' }]);
  assert.deepEqual(w.refusals, []);
});

test('file.diff.open: never writes through a symlinked preview folder', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  const target = join(root, 'target');
  mkdirSync(target);
  symlinkSync(target, join(ws, '.repo-deck'));
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', group: 'unstaged' });
  assert.deepEqual(res, { opened: false, reason: 'preview-dir-unsafe' });
  assert.equal(existsSync(join(target, 'a.txt.gitdiff')), false);
});

test('opening a repository that no workspace contains says there is no workspace', async () => {
  const root = folder();
  const ws = join(root, 'ws');
  mkdirSync(ws);
  const outside = repo(join(root, 'fallback', 'api'));
  const w = await mount(ws, { rootDir: join(root, 'fallback') });
  await w.request('repos.list');

  const noWorkspace = { opened: false, reason: 'no-workspace' };
  assert.deepEqual(await w.request('file.open', { repoPath: outside, file: 'a.txt' }), noWorkspace);
  assert.deepEqual(await w.request('file.reveal', { repoPath: outside, file: 'a.txt' }), noWorkspace);
  assert.deepEqual(await w.request('repo.open', { path: outside }), noWorkspace);
  assert.deepEqual(await w.request('file.diff.open', { path: outside, file: 'a.txt', group: 'unstaged' }), noWorkspace);
  assert.deepEqual(w.host.callsOf('editor.open'), []);
});

test('file.diff: an untracked file is not read through a symlink out of the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(root, join(ws, 'link'));
  const w = await mount(ws);

  await assert.rejects(
    w.request('file.diff', { path: ws, file: 'link/secret.txt', group: 'untracked' }),
    /outside the repository/,
  );
});

test('file.sendToAgent: sends only to a listed agent terminal', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);

  await assert.rejects(
    w.request('file.sendToAgent', { repoPath: ws, file: 'a.txt', terminalId: 'nope' }),
    /agent not found/,
  );
  assert.deepEqual(w.host.callsOf('terminal.sendText'), []);

  const res = await w.request('file.sendToAgent', { repoPath: ws, file: 'a.txt', terminalId: 't1' });
  assert.deepEqual(res, { accepted: true });
  assert.equal(w.host.callsOf('terminal.sendText').length, 1);
  assert.deepEqual(w.refusals, []);
});

test('agents.targets: a title Orca leaves null reaches the panel as undefined', async () => {
  const w = await mount(repo(join(folder(), 'ws')));
  const { agents } = await w.request('agents.targets');
  assert.equal(agents.length, 1);
  assert.equal(agents[0]?.title, undefined);
  assert.equal(agents[0]?.agent, 'claude');
});

// Orca rejects an answer with an undefined value (a key must be left out); mountWorker does not.
const assertPlainJson = (value: unknown): void => {
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
};

test('answers leave out absent values instead of sending undefined', async () => {
  const ws = folder();
  const api = repo(join(ws, 'api'));
  mkdirSync(join(ws, 'empty'));
  git(join(ws, 'empty'), 'init', '-q', '-b', 'main');
  const w = await mount(ws);

  const scan = await w.request('repos.list');
  assert.equal(scan.repos.length, 2);
  assertPlainJson(scan);
  assertPlainJson(await w.request('repo.branches', { path: api }));
  assertPlainJson(await w.request('repo.graph', { path: api, limit: 50, remotes: false }));
  assertPlainJson(await w.request('agents.targets'));
});
