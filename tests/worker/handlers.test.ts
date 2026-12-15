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
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { mockHost, mountWorker } from 'orca/testing';
import { afterAll, test, vi } from 'vitest';

Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
});
vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
const worker = await import('../../src/worker/main');

const base = realpathSync(mkdtempSync(join(tmpdir(), 'repo-deck-handlers-')));
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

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

const mount = async (ws: string, settings: Record<string, string> = {}, results: Record<string, unknown> = {}) => {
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
      ...results,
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
  await assert.rejects(w.request('repo.undoCommit', { path: other }), refused);
  await assert.rejects(w.request('repo.switch', { path: other, branch: 'feature', remote: false }), refused);
  await assert.rejects(w.request('repo.fetch', { path: other }), refused);
  await assert.rejects(w.request('file.discard', { path: other, files: ['a.txt'], changeGroup: 'unstaged' }), refused);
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

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'unstaged' }), {
    ok: true,
  });
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'staged\n');
  assert.deepEqual(staged(ws), ['*.txt', 'a.txt']);
  assert.equal(readFileSync(join(ws, '*.txt'), 'utf8'), 'y\n');
});

test('file.discard: brings back a deleted file', async () => {
  const ws = repo(join(folder(), 'ws'));
  rmSync(join(ws, 'a.txt'));
  const w = await mount(ws);

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'unstaged' }), {
    ok: true,
  });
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

  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['*.txt'], changeGroup: 'untracked' }), {
    ok: true,
  });
  assert.equal(existsSync(join(ws, '*.txt')), false);
  assert.equal(existsSync(join(ws, 'b.txt')), true);

  await w.request('file.discard', { path: ws, files: ['secret.env'], changeGroup: 'untracked' });
  await w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'untracked' });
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
  assert.deepEqual(await w.request('file.discard', { path: ws, files, changeGroup: 'unstaged' }), { ok: true });
  assert.deepEqual(await w.request('file.discard', { path: ws, files: ['src/new.txt'], changeGroup: 'untracked' }), {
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

  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'staged' }),
    /invalid operation/,
  );
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'conflict' }),
    /invalid operation/,
  );
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['../secret.txt'], changeGroup: 'untracked' }),
    /invalid path/,
  );
  await assert.rejects(
    w.request('file.discard', { path: ws, files: ['link/secret.txt'], changeGroup: 'untracked' }),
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
  write(ws, 'build/out/ignored.o', 'x\n');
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

test('repo.undoCommit: removes the last commit, leaves its changes staged and returns its message', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'b.txt', 'b\n');
  git(ws, 'add', 'b.txt');
  git(ws, 'commit', '-m', 'add b', '-m', 'body line');
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  assert.deepEqual(await w.request('repo.undoCommit', { path: ws }), { ok: true, message: 'add b\n\nbody line' });
  assert.equal(git(ws, 'log', '--format=%s'), 'init');
  assert.deepEqual(staged(ws), ['b.txt']);
  assert.equal(git(ws, 'diff', '--name-only'), 'a.txt');
});

test('repo.undoCommit: refuses the first commit', async () => {
  const ws = repo(join(folder(), 'ws'));
  const before = git(ws, 'rev-parse', 'HEAD');
  const w = await mount(ws);

  const res = await w.request('repo.undoCommit', { path: ws });
  assert.deepEqual(res, { ok: false, error: 'The first commit cannot be undone.' });
  assert.equal(git(ws, 'rev-parse', 'HEAD'), before);
});

test('repo.undoCommit: refuses a merge commit', async () => {
  const ws = repo(join(folder(), 'ws'));
  git(ws, 'switch', '-c', 'side');
  git(ws, 'commit', '--allow-empty', '-m', 'side');
  git(ws, 'switch', '-');
  git(ws, 'merge', '--no-ff', '-m', 'merge side', 'side');
  const before = git(ws, 'rev-parse', 'HEAD');
  const w = await mount(ws);

  const res = await w.request('repo.undoCommit', { path: ws });
  assert.deepEqual(res, { ok: false, error: 'A merge commit cannot be undone here.' });
  assert.equal(git(ws, 'rev-parse', 'HEAD'), before);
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

test('repo.graph: a branch that reads as an option is refused', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);

  const request = w.request('repo.graph', { path: ws, limit: 50, remotes: false, branch: '--all' });
  await assert.rejects(request, /invalid branch/);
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

  const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });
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

  const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });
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
  assert.deepEqual(
    await w.request('file.diff.open', { path: outside, file: 'a.txt', changeGroup: 'unstaged' }),
    noWorkspace,
  );
  assert.deepEqual(w.host.callsOf('editor.open'), []);
});

test('file.diff: an untracked file is not read through a symlink out of the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  write(root, 'secret.txt', 's\n');
  symlinkSync(root, join(ws, 'link'));
  const w = await mount(ws);

  await assert.rejects(
    w.request('file.diff', { path: ws, file: 'link/secret.txt', changeGroup: 'untracked' }),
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

const commit = (dir: string, message: string): string => {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
};

/** Puts a fake `orca` CLI first in PATH: it records its arguments and prints `answer`. */
const withOrcaCli = async (answer: unknown, run: (calls: () => string[]) => Promise<void>): Promise<void> => {
  const bin = folder();
  const log = join(bin, 'calls');
  write(bin, 'answer.json', JSON.stringify(answer));
  write(bin, 'orca', `#!/bin/sh\necho "$*" >> '${log}'\ncat '${join(bin, 'answer.json')}'\n`);
  execFileSync('chmod', ['+x', join(bin, 'orca')]);
  const path = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${path}`;
  try {
    await run(() => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []));
  } finally {
    process.env.PATH = path;
  }
};

const preview = (
  ws: string,
  name: string,
): { title: string; file: string; diff: string; truncated: boolean; repoPath: string; missing: boolean } =>
  JSON.parse(readFileSync(join(ws, '.repo-deck', `${name}.gitdiff`), 'utf8'));

test('repo.files: lists conflicts first, then staged, unstaged and untracked files', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'b.txt', 'b\n');
  write(ws, 'c.txt', 'c\n');
  commit(ws, 'more');
  git(ws, 'switch', '-q', '-c', 'side');
  write(ws, 'c.txt', 'side\n');
  commit(ws, 'side');
  git(ws, 'switch', '-q', 'main');
  write(ws, 'c.txt', 'main\n');
  commit(ws, 'main');
  assert.throws(() => git(ws, 'merge', 'side'));
  write(ws, 'a.txt', 'staged\n');
  git(ws, 'add', 'a.txt');
  write(ws, 'b.txt', 'unstaged\n');
  write(ws, '0.txt', 'untracked\n');
  const w = await mount(ws);

  const res = await w.request('repo.files', { path: ws });
  assert.deepEqual(
    res.files.map((f) => [f.changeGroup, f.path]),
    [
      ['conflict', 'c.txt'],
      ['staged', 'a.txt'],
      ['unstaged', 'b.txt'],
      ['untracked', '0.txt'],
    ],
  );
  assert.equal(res.total, 4);
});

test('file.log: follows a rename and names the file as each commit had it', async () => {
  const ws = repo(join(folder(), 'ws'));
  git(ws, 'mv', 'a.txt', 'renamed.txt');
  commit(ws, 'rename');
  const w = await mount(ws);

  const res = await w.request('file.log', { path: ws, file: 'renamed.txt' });
  assert.deepEqual(
    res.commits.map((c) => [c.subject, c.path]),
    [
      ['rename', 'renamed.txt'],
      ['init', 'a.txt'],
    ],
  );
  assert.equal(res.truncated, false);
  await assert.rejects(w.request('file.log', { path: ws, file: '../x' }), /invalid path/);
});

test('commit.detail and commit.diff: show the message, the files and the change of one commit', async () => {
  const ws = repo(join(folder(), 'ws'));
  git(ws, 'mv', 'a.txt', 'renamed.txt');
  write(ws, 'b.txt', 'added\n');
  const hash = commit(ws, 'subject\n\nbody line');
  const w = await mount(ws);

  const detail = await w.request('commit.detail', { path: ws, hash });
  assert.equal(detail.body, 'subject\n\nbody line');
  assert.deepEqual(detail.files, [
    { statusLetter: 'A', path: 'b.txt' },
    { statusLetter: 'R', path: 'renamed.txt', origPath: 'a.txt' },
  ]);

  const added = await w.request('commit.diff', { path: ws, hash, file: 'b.txt' });
  assert.match(added.diff, /^\+added$/m);
  assert.equal(added.truncated, false);
  const renamed = await w.request('commit.diff', { path: ws, hash, file: 'renamed.txt', origFile: 'a.txt' });
  assert.match(renamed.diff, /^rename from a\.txt$/m);
  await assert.rejects(w.request('commit.detail', { path: ws, hash: '--all' }), /invalid commit hash/);
  await assert.rejects(
    w.request('commit.diff', { path: ws, hash, file: 'renamed.txt', origFile: '../x' }),
    /invalid path/,
  );
});

test('file.diff: shows the change of the asked change group, and the content of an untracked file', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'indexed\n');
  git(ws, 'add', 'a.txt');
  write(ws, 'a.txt', 'worktree\n');
  write(ws, 'new.txt', 'brand new\n');
  const w = await mount(ws);
  const diff = async (file: string, changeGroup: 'staged' | 'unstaged' | 'untracked') =>
    (await w.request('file.diff', { path: ws, file, changeGroup })).diff;

  assert.match(await diff('a.txt', 'staged'), /^-a\n\+indexed$/m);
  assert.match(await diff('a.txt', 'unstaged'), /^-indexed\n\+worktree$/m);
  assert.match(await diff('new.txt', 'untracked'), /^\+brand new$/m);
});

test('file.diff: a diff too large to show is cut and says so', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'big.txt', `${'x'.repeat(99)}\n`.repeat(90_000));
  const w = await mount(ws);

  const res = await w.request('file.diff', { path: ws, file: 'big.txt', changeGroup: 'untracked' });
  assert.equal(res.truncated, true);
  assert.ok(res.diff.length < 8 << 20);
});

test('file.diff.open: with a commit, previews the change of that commit', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'second\n');
  const hash = commit(ws, 'second');
  write(ws, 'a.txt', 'dirty\n');
  const w = await mount(ws);

  const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged', hash });
  assert.deepEqual(res, { opened: true });
  const shown = preview(ws, 'a.txt');
  assert.equal(shown.title, hash.slice(0, 10));
  assert.match(shown.diff, /^\+second$/m);
  assert.doesNotMatch(shown.diff, /dirty/);
});

test('file.diff.open: the preview names the repository and whether the file is still there', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });
  assert.equal(preview(ws, 'a.txt').repoPath, ws);
  assert.equal(preview(ws, 'a.txt').missing, false);

  const hash = commit(ws, 'second');
  rmSync(join(ws, 'a.txt'));
  await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged', hash });
  assert.equal(preview(ws, 'a.txt').missing, true);
});

test('file.diff.open: with diffTabs = single, every diff goes to the same tab', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  write(ws, 'new.txt', 'brand new\n');
  const w = await mount(ws, { diffTabs: 'single' });

  await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });
  await w.request('file.diff.open', { path: ws, file: 'new.txt', changeGroup: 'untracked' });

  const opened = { workspaceId: 'w1', path: '.repo-deck/preview.gitdiff' };
  assert.deepEqual(w.host.callsOf('editor.open'), [opened, opened]);
  assert.equal(preview(ws, 'preview').file, 'new.txt');
  assert.deepEqual(w.refusals, []);
});

test('file.diff.open: previews an untracked file', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'new.txt', 'brand new\n');
  const w = await mount(ws);

  await w.request('file.diff.open', { path: ws, file: 'new.txt', changeGroup: 'untracked' });
  assert.match(preview(ws, 'new.txt').diff, /^\+brand new$/m);
});

test('file.diff.open: removes old leftover temporary files and keeps only the latest 20 previews', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  const dir = join(ws, '.repo-deck');
  mkdirSync(dir);
  const age = (name: string, hours: number): void => {
    write(dir, name, '{}');
    const at = new Date(Date.now() - hours * 3_600_000);
    utimesSync(join(dir, name), at, at);
  };
  age('old.gitdiff.1.x.tmp', 2);
  age('fresh.gitdiff.2.y.tmp', 0);
  for (let i = 1; i <= 20; i++) age(`p${i}.gitdiff`, i);
  const w = await mount(ws);

  await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'unstaged' });
  assert.equal(existsSync(join(dir, 'old.gitdiff.1.x.tmp')), false);
  assert.equal(existsSync(join(dir, 'fresh.gitdiff.2.y.tmp')), true);
  assert.equal(existsSync(join(dir, 'a.txt.gitdiff')), true);
  assert.equal(existsSync(join(dir, 'p19.gitdiff')), true);
  assert.equal(existsSync(join(dir, 'p20.gitdiff')), false);
});

test("file.diff.open: the native engine hands the file to Orca's diff and writes no preview", async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  git(ws, 'add', 'a.txt');
  const w = await mount(ws);

  await withOrcaCli({ result: { opened: true } }, async (calls) => {
    const res = await w.request('file.diff.open', { path: ws, file: 'a.txt', changeGroup: 'staged', engine: 'native' });
    assert.deepEqual(res, { opened: true });
    assert.deepEqual(calls(), [`file diff --path a.txt --worktree path:${ws} --focus --json --staged`]);
  });
  assert.equal(existsSync(join(ws, '.repo-deck')), false);
});

test('file.diff.open: falls back to the preview when Orca cannot show the native diff', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);

  await withOrcaCli({ result: { opened: false } }, async () => {
    const res = await w.request('file.diff.open', {
      path: ws,
      file: 'a.txt',
      changeGroup: 'unstaged',
      engine: 'native',
    });
    assert.deepEqual(res, { opened: true });
  });
  assert.match(preview(ws, 'a.txt').diff, /^\+changed$/m);
});

test('file.open, file.reveal and repo.open: address the file inside the workspace that holds the repo', async () => {
  const ws = folder();
  const api = repo(join(ws, 'api'));
  const w = await mount(ws, {}, { 'commands.run': { ran: true } });

  assert.deepEqual(await w.request('file.open', { repoPath: api, file: 'a.txt' }), { opened: true });
  assert.deepEqual(await w.request('file.reveal', { repoPath: api, file: 'a.txt' }), { opened: true });
  assert.deepEqual(await w.request('repo.open', { path: api }), { opened: true });
  const opened = { workspaceId: 'w1', path: 'api/a.txt' };
  assert.deepEqual(w.host.callsOf('editor.open'), [opened, opened]);
  assert.equal(w.host.callsOf('workspace.open').length, 3);
});

test('file.open: without the repo in the active workspace, picks the deepest one that contains it', async () => {
  const root = folder();
  const active = join(root, 'active');
  mkdirSync(active);
  const api = repo(join(root, 'fallback', 'changeGroup', 'api'));
  const workspace = (id: string, path: string) => ({
    id,
    kind: 'folder',
    name: id,
    path,
    branch: 'main',
    hostId: 'local',
  });
  const w = await mount(
    active,
    { rootDir: join(root, 'fallback') },
    {
      'workspace.readContext': { workspaceId: 'ws', displayName: 'ws', branch: 'main', terminals: [] },
      'workspace.list': {
        workspaces: [
          workspace('shallow', join(root, 'fallback')),
          workspace('deep', join(root, 'fallback', 'changeGroup')),
          { ...workspace('ws', active), name: 'ws' },
        ],
        truncated: false,
      },
    },
  );

  await w.request('file.open', { repoPath: api, file: 'a.txt' });
  assert.deepEqual(w.host.callsOf('editor.open'), [{ workspaceId: 'deep', path: 'api/a.txt' }]);
});

test('repos.list: tells same-named workspaces apart by their terminals', async () => {
  const root = folder();
  const one = repo(join(root, 'one'));
  const two = repo(join(root, 'two'));
  const twin = (id: string, path: string) => ({
    id,
    kind: 'folder',
    name: 'ws',
    path,
    branch: 'main',
    hostId: 'local',
  });
  const results = {
    'workspace.readContext': { workspaceId: 'x', displayName: 'ws', branch: 'main', terminals: [{ id: 'term_2' }] },
    'workspace.list': { workspaces: [twin('w1', one), twin('w2', two)], truncated: false },
  };

  await withOrcaCli({ result: { terminals: [{ handle: 'term_2', worktreePath: two }] } }, async () => {
    const w = await mount(one, {}, results);
    assert.equal((await w.request('repos.list')).workspacePath, two);
  });
  await withOrcaCli({ result: { terminals: [] } }, async () => {
    const w = await mount(one, {}, results);
    assert.equal((await w.request('repos.list')).source, 'ambiguous');
  });
});

test('repos.list: a repository whose config git cannot read is skipped with the reason', async () => {
  const ws = folder();
  const broken = repo(join(ws, 'broken'));
  write(broken, '.git/config', '[core\n');
  const w = await mount(ws);

  const res = await w.request('repos.list');
  assert.deepEqual(res.repos, []);
  assert.deepEqual(
    res.skipped.map((r) => [r.path, r.reason]),
    [[broken, 'config-error']],
  );
});

test('file.stage and file.discard: report what git refused', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'changed\n');
  const w = await mount(ws);
  await w.request('repos.list');
  write(ws, '.git/index.lock', '');

  for (const res of [
    await w.request('file.stage', { path: ws, files: ['a.txt'], op: 'stage' }),
    await w.request('file.discard', { path: ws, files: ['a.txt'], changeGroup: 'unstaged' }),
  ]) {
    assert.equal(res.ok, false);
    assert.match(res.ok ? '' : res.error, /index\.lock/);
  }
  assert.equal(readFileSync(join(ws, 'a.txt'), 'utf8'), 'changed\n');
});

type GrepInput = { path: string; query: string; paths?: readonly string[] };

const grep = (w: Awaited<ReturnType<typeof mount>>, input: GrepInput) => w.request('repo.grep', input);

test('repo.grep: finds files holding every word, tracked or untracked, never ignored or binary ones', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, '.gitignore', 'build/\n');
  mkdirSync(join(ws, 'src'));
  mkdirSync(join(ws, 'build'));
  write(ws, 'src/both.ts', 'const Alpha = 1;\n\nexport const beta = Alpha;\n');
  write(ws, 'only-alpha.md', 'alpha\n');
  git(ws, 'add', '.');
  git(ws, 'commit', '-q', '-m', 'files');
  write(ws, 'new.txt', 'BETA and alpha\n');
  write(ws, 'build/out.js', 'alpha beta\n');
  writeFileSync(join(ws, 'bin.dat'), Buffer.from('alpha beta\0\x01'));
  const w = await mount(ws);

  const found = await grep(w, { path: ws, query: 'alpha  beta' });
  assert.deepEqual(found, {
    files: [
      { path: 'new.txt', hits: [{ line: 1, text: 'BETA and alpha', cutStart: false, cutEnd: false }] },
      {
        path: 'src/both.ts',
        hits: [
          { line: 1, text: 'const Alpha = 1;', cutStart: false, cutEnd: false },
          { line: 3, text: 'export const beta = Alpha;', cutStart: false, cutEnd: false },
        ],
      },
    ],
    truncated: false,
  });
  assert.deepEqual(await grep(w, { path: ws, query: 'nothing-like-this' }), { files: [], truncated: false });
});

test('repo.grep: a word that looks like an option is searched as text', async () => {
  const ws = repo(join(folder(), 'ws'));
  write(ws, 'a.txt', 'run with -O less\n');
  const w = await mount(ws);

  assert.deepEqual(
    (await grep(w, { path: ws, query: '-O' })).files.map((f) => f.path),
    ['a.txt'],
  );
});

test('repo.grep: searches only under the given paths, which must stay in the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  mkdirSync(join(ws, 'docs'));
  write(ws, 'docs/a.md', 'needle\n');
  write(ws, 'b.md', 'needle\n');
  write(ws, 'c.md', 'needle\n');
  const w = await mount(ws);

  const under = await grep(w, { path: ws, query: 'needle', paths: ['docs/', 'c.md'] });
  assert.deepEqual(
    under.files.map((f) => f.path),
    ['c.md', 'docs/a.md'],
  );
  await assert.rejects(grep(w, { path: ws, query: 'needle', paths: ['../'] }), /invalid path/);
  await assert.rejects(grep(w, { path: ws, query: 'n' }), /invalid search query/);
});

test('repo.grep: never reads through a symlink out of the repository', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  mkdirSync(join(root, 'out'));
  write(root, 'out/secret.txt', 'needle\n');
  symlinkSync(join(root, 'out'), join(ws, 'linked-dir'));
  symlinkSync(join(root, 'out/secret.txt'), join(ws, 'linked-file'));
  const w = await mount(ws);

  assert.deepEqual(await grep(w, { path: ws, query: 'needle' }), { files: [], truncated: false });
});

test('repo.grep: past the cap, says lines are missing and keeps long lines short', async () => {
  const ws = repo(join(folder(), 'ws'));
  const line = `${'x'.repeat(2000)} needle ${'y'.repeat(2000)}\n`;
  for (let i = 0; i < 30; i++) write(ws, `f${i}.txt`, line.repeat(30));
  write(ws, 'z.txt', 'needle\n');
  const w = await mount(ws);

  const found = await grep(w, { path: ws, query: 'needle' });
  assert.equal(found.truncated, true);
  assert.ok(found.files.length > 0);
  for (const f of found.files) {
    assert.ok(f.hits.length <= 20, 'at most MAX_HITS_PER_FILE lines of a file');
    for (const h of f.hits) assert.ok(h.text.includes('needle') && h.text.length <= 200);
  }
});

test('file.log: lists the newest 200 commits and says when there are more', async () => {
  const ws = repo(join(folder(), 'ws'));
  for (let i = 0; i < 200; i++) {
    write(ws, 'a.txt', `${i}\n`);
    git(ws, 'commit', '-q', '-a', '-m', `change ${i}`);
  }
  const w = await mount(ws);
  const log = await w.request('file.log', { path: ws, file: 'a.txt' });
  assert.equal(log.commits.length, 200);
  assert.equal(log.commits[0]?.subject, 'change 199');
  assert.equal(log.truncated, true);
});

test('repo.tree: lists at most 5000 files and keeps the real total', async () => {
  const ws = repo(join(folder(), 'ws'));
  for (let i = 0; i < 5000; i++) write(ws, `f${i}`, '');
  const w = await mount(ws);
  const tree = await w.request('repo.tree', { path: ws });
  assert.equal(tree.paths.length, 5000);
  assert.equal(tree.total, 5001);
});
