import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mockHost, mountWorker } from 'orca/testing';
import { afterAll, test, vi } from 'vitest';

Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
const worker = await import('../../src/worker/main');

const base = realpathSync(mkdtempSync(join(tmpdir(), 'repo-deck-status-bar-')));
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

test('the status bar is updated on start and every two minutes, without any panel request', async () => {
  const ws = join(base, 'ws');
  mkdirSync(ws);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: ws });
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
  await mountWorker(worker, { host });
  const shown = (): number => host.callsOf('statusBar.update').length;
  // Not `vi.waitFor`: with fake timers it moves the fake clock while it waits.
  const settled = async (): Promise<number> => {
    for (let i = 0; i < 200 && shown() === 0; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 500));
    return shown();
  };

  assert.equal(await settled(), 1);
  vi.advanceTimersByTime(119_999);
  assert.equal(await settled(), 1);
  vi.advanceTimersByTime(1);
  assert.equal(await settled(), 2);
});
