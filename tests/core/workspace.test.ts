import assert from 'node:assert/strict';
import { test } from 'vitest';

import { byWorkspaceId, pickWorkspace } from '../../src/core/repo/workspace';

const ws = (name: string, path: string, branch: string | undefined = 'develop') => ({
  name,
  path,
  branch,
});
const ctx = { displayName: 'develop', branch: 'develop' };

test('pickWorkspace: a single candidate', () => {
  const list = [ws('develop', '/a/CORE-PDF'), ws('main', '/a/x', 'main')];
  assert.deepEqual(pickWorkspace(list, ctx, []), { kind: 'found', ws: list[0] });
});

test('pickWorkspace: no candidate', () => {
  assert.deepEqual(pickWorkspace([ws('main', '/a', 'main')], ctx, []), { kind: 'none' });
});

test('pickWorkspace: same-named workspaces resolved by the terminal', () => {
  const list = [ws('develop', '/a/CORE-PDF'), ws('develop', '/a/aily-instruments')];
  assert.deepEqual(pickWorkspace(list, ctx, ['/a/aily-instruments']), {
    kind: 'found',
    ws: list[1],
  });
});

test('pickWorkspace: terminal in a subfolder, the deepest wins', () => {
  const list = [ws('develop', '/a'), ws('develop', '/a/b')];
  assert.deepEqual(pickWorkspace(list, ctx, ['/a/b/src']), {
    kind: 'found',
    ws: list[1],
  });
});

test('pickWorkspace: same-named workspaces without terminals = ambiguous', () => {
  const list = [ws('develop', '/a/CORE-PDF'), ws('develop', '/a/aily-instruments')];
  assert.deepEqual(pickWorkspace(list, ctx, []), {
    kind: 'ambiguous',
    names: ['/a/CORE-PDF', '/a/aily-instruments'],
  });
});

test('pickWorkspace: /ab is not inside /a', () => {
  const list = [ws('develop', '/a'), ws('develop', '/ab')];
  assert.deepEqual(pickWorkspace(list, ctx, ['/ab/x']), { kind: 'found', ws: list[1] });
});

test('pickWorkspace: workspaceId resolves same name and branch', () => {
  const list = [
    { id: 'r1::/a/main', ...ws('main', '/a/main', 'main') },
    { id: 'r2::/b/main', ...ws('main', '/b/main', 'main') },
  ];
  const c = { displayName: 'main', branch: 'main', workspaceId: 'r2::/b/main' };
  assert.deepEqual(pickWorkspace(list, c, []), { kind: 'found', ws: list[1] });
});

test('byWorkspaceId: exact id, then the path after ::', () => {
  const list = [
    { id: 'x', ...ws('main', '/a/main', 'main') },
    { id: 'y', ...ws('main', '/b/main', 'main') },
  ];
  assert.equal(byWorkspaceId(list, 'y'), list[1]);
  assert.equal(byWorkspaceId(list, 'repo::/a/main'), list[0]);
  assert.equal(byWorkspaceId(list, 'folder:abc'), undefined);
  assert.equal(byWorkspaceId(list, 'repo::/c'), undefined);
});

test('pickWorkspace: unknown workspaceId falls back to name and branch', () => {
  const list = [ws('develop', '/a/x')];
  const c = { ...ctx, workspaceId: 'folder:zzz' };
  assert.deepEqual(pickWorkspace(list, c, []), { kind: 'found', ws: list[0] });
});
