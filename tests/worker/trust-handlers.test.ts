import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const list = async (w: Awaited<ReturnType<typeof mount>>) => w.request('repos.list');

test('explicit revocation overrides parent and automatic trust, survives restart and requires explicit restoration', async () => {
  const ws = repo(join(folder(), 'ws'));
  const nested = repo(join(ws, 'nested'));
  const w = await mount(ws, { autoTrustWorkspace: 'children' });
  await list(w);
  const result = await w.request('trust.revoke', { path: ws, scope: 'repo' });
  assert.equal(result.ok, true);
  let scan = await list(w);
  assert.deepEqual(
    scan.repos.map((r) => r.path),
    [nested],
  );
  const skipped = scan.skipped.find((r) => r.path === ws);
  assert.equal(skipped?.reason, 'trust-revoked');
  assert.ok(skipped?.revocation);
  await assert.rejects(w.request('repo.files', { path: ws }), /trust revoked/);
  await assert.rejects(w.request('file.create', { path: ws, file: 'blocked', kind: 'file' }), /trust revoked/);
  await assert.rejects(w.request('file.open', { repoPath: ws, file: 'a.txt' }), /trust revoked/);
  assert.equal(existsSync(join(ws, 'blocked')), false);
  await w.request('trust.add', { path: base });
  assert.equal((await list(w)).skipped.find((r) => r.path === ws)?.reason, 'trust-revoked');
  const revokedTrust = String(w.host.data().settings.revokedTrust);
  const restarted = await mount(ws, { revokedTrust, autoTrustWorkspace: 'children' });
  assert.equal((await list(restarted)).skipped.find((r) => r.path === ws)?.reason, 'trust-revoked');
  assert.deepEqual(await restarted.request('trust.add', { path: ws, restore: skipped.revocation }), { ok: true });
  scan = await list(restarted);
  assert.ok(scan.repos.some((r) => r.path === ws));
});

test('subtree revocation covers existing and future nested repositories but not adjacent names', async () => {
  const root = folder();
  const parent = repo(join(root, 'app'));
  const nested = repo(join(parent, 'nested'));
  const sibling = repo(join(root, 'app-other'));
  const w = await mount(root);
  await list(w);
  const outcome = await w.request('trust.revoke', { path: parent, scope: 'tree' });
  assert.ok(outcome.ok);
  assert.ok(outcome.paths.includes(nested));
  const future = repo(join(parent, 'future'));
  const scan = await list(w);
  assert.deepEqual(
    scan.repos.map((r) => r.path),
    [sibling],
  );
  for (const path of [parent, nested, future]) {
    assert.equal(scan.skipped.find((r) => r.path === path)?.reason, 'trust-revoked');
    await assert.rejects(w.request('repo.fetch', { path }), /trust revoked/);
  }
});

test('one worktree can be revoked independently and all worktrees can be revoked by common directory', async () => {
  const root = folder();
  const main = repo(join(root, 'main'));
  const other = join(root, 'other');
  git(main, 'worktree', 'add', '-q', '-b', 'other', other);
  const w = await mount(main);
  await list(w);
  assert.ok((await w.request('trust.revoke', { path: main, scope: 'repo' })).ok);
  const individual = await list(w);
  assert.ok(individual.repos.some((r) => r.path === other));
  assert.equal(individual.skipped.filter((r) => r.path === main).length, 1);
  const restarted = await mount(main, { revokedTrust: String(w.host.data().settings.revokedTrust) });
  assert.ok((await list(restarted)).repos.some((r) => r.path === other));
  assert.deepEqual((await restarted.request('repo.files', { path: other })).files, []);
  assert.ok((await restarted.request('trust.revoke', { path: other, scope: 'repository' })).ok);
  const future = join(root, 'future');
  git(main, 'worktree', 'add', '-q', '-b', 'future', future);
  const next = await mount(root, { revokedTrust: String(restarted.host.data().settings.revokedTrust) });
  const scan = await list(next);
  for (const path of [main, other, future]) {
    assert.equal(scan.skipped.find((r) => r.path === path)?.reason, 'trust-revoked');
    await assert.rejects(next.request('repo.files', { path }), /trust revoked/);
  }
});

test('restoring a revocation still rejects config that can run commands', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);
  await list(w);
  await w.request('trust.revoke', { path: ws, scope: 'repo' });
  const r = (await list(w)).skipped[0]?.revocation;
  assert.ok(r);
  git(ws, 'config', 'core.fsmonitor', 'dangerous-command');
  await w.request('trust.add', { path: ws, restore: r });
  assert.equal((await list(w)).skipped[0]?.reason, 'risky-config');
});

const waitFor = async (predicate: () => boolean): Promise<void> => {
  const deadline = Date.now() + 10_000;
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail('timed out waiting for fixture');
    await new Promise((r) => setTimeout(r, 10));
  }
};

test('revocation kills a running commit hook and its children before reporting success', async () => {
  const ws = repo(join(folder(), 'ws'));
  const started = join(ws, 'started');
  const finished = join(ws, 'finished');
  const hook = join(ws, '.git/hooks/pre-commit');
  writeFileSync(hook, '#!/bin/sh\necho started > "' + started + '"\nsleep 30\necho finished > "' + finished + '"\n');
  chmodSync(hook, 0o755);
  write(ws, 'a.txt', 'changed\n');
  git(ws, 'add', 'a.txt');
  const w = await mount(ws);
  await list(w);
  const pending = w.request('repo.commit', { path: ws, message: 'must not commit' });
  const cancelled = assert.rejects(pending, /trust revoked/);
  await waitFor(() => existsSync(started));
  const revoked = await w.request('trust.revoke', { path: ws, scope: 'repo' });
  assert.ok(revoked.ok);
  await cancelled;
  assert.equal(existsSync(finished), false);
  assert.equal(existsSync(join(ws, '.git/index.lock')), false);
  assert.equal(git(ws, 'log', '-1', '--format=%s'), 'init');
});

test('a direct request using a symlink alias cannot bypass a revocation', async () => {
  const root = folder();
  const ws = repo(join(root, 'ws'));
  const alias = join(root, 'alias');
  const { symlinkSync } = await import('node:fs');
  symlinkSync(ws, alias, 'dir');
  const w = await mount(ws);
  await list(w);
  await w.request('trust.revoke', { path: ws, scope: 'repo' });
  await assert.rejects(w.request('repo.files', { path: alias }), /trust revoked/);
});

test('saving a revocation failure is reported without silently changing trust', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);
  await list(w);
  w.host.respond('settings.set', () => {
    throw new Error('settings disk full');
  });
  const result = await w.request('trust.revoke', { path: ws, scope: 'repo' });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /settings disk full/);
  assert.equal(w.host.data().settings.revokedTrust, undefined);
  assert.ok((await list(w)).repos.some((r) => r.path === ws));
});

test('revoked repositories are rejected before config commands, including after restart', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);
  await list(w);
  await w.request('trust.revoke', { path: ws, scope: 'repo' });
  const runtime = await import('../../src/worker/git');
  const config = vi.spyOn(runtime, 'readConfig');
  try {
    const restarted = await mount(ws, { revokedTrust: String(w.host.data().settings.revokedTrust) });
    const scan = await list(restarted);
    assert.equal(scan.skipped[0]?.reason, 'trust-revoked');
    assert.equal(
      config.mock.calls.some(([path]) => path === ws),
      false,
    );
  } finally {
    config.mockRestore();
  }
});

test('a request waiting for host data cannot later open a revoked repository file', async () => {
  const ws = repo(join(folder(), 'ws'));
  const w = await mount(ws);
  await list(w);
  let waiting = false;
  let release!: (value: unknown) => void;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  w.host.respond('workspace.list', () => {
    waiting = true;
    return gate;
  });
  const before = w.host.callsOf('editor.open').length;
  const pending = w.request('file.open', { repoPath: ws, file: 'a.txt' });
  const refused = assert.rejects(pending, /trust revoked/);
  await waitFor(() => waiting);
  const revoking = w.request('trust.revoke', { path: ws, scope: 'repo' });
  // mountWorker.request also waits for unrelated host calls to settle.
  await waitFor(() => w.host.data().settings.revokedTrust !== undefined);
  release({
    workspaces: [{ id: 'w1', kind: 'folder', name: 'ws', path: ws, branch: 'main', hostId: 'local' }],
    truncated: false,
  });
  await refused;
  assert.ok((await revoking).ok);
  assert.equal(w.host.callsOf('editor.open').length, before);
});

test('restoring automatic workspace trust does not grant trust to nested repositories', async () => {
  const ws = repo(join(folder(), 'ws'));
  const nested = repo(join(ws, 'nested'));
  const w = await mount(ws, { trustedDirs: '', autoTrustWorkspace: 'root' });
  await list(w);
  await w.request('trust.revoke', { path: ws, scope: 'repo' });
  const rule = (await list(w)).skipped.find((r) => r.path === ws)?.revocation;
  assert.ok(rule);
  await w.request('trust.add', { path: ws, restore: rule });
  assert.equal(w.host.data().settings.trustedDirs, '');
  const scan = await list(w);
  assert.ok(scan.repos.some((r) => r.path === ws));
  assert.equal(
    scan.repos.some((r) => r.path === nested),
    false,
  );
});
