import assert from 'node:assert/strict';
import { test } from 'vitest';

import { pathCandidates } from '../../src/core/panel/pathfit';

const DEEP = 'packages/web-dashboard/src/components/invoice-table';
const TWIN = 'packages/admin-console/src/components/invoice-table';

test('start: folders are dropped from the front, the full path first', () => {
  assert.deepEqual(pathCandidates(DEEP, [], 'start'), [
    DEEP,
    '…/web-dashboard/src/components/invoice-table',
    '…/src/components/invoice-table',
    '…/components/invoice-table',
    '…/invoice-table',
  ]);
});

test('middle: the top folder stays while folders are dropped after it', () => {
  assert.deepEqual(pathCandidates(DEEP, [], 'middle'), [
    DEEP,
    'packages/…/src/components/invoice-table',
    'packages/…/components/invoice-table',
    'packages/…/invoice-table',
    '…/invoice-table',
  ]);
});

test('initials: parents are cut to their first letter from the front; a dot folder keeps its dot', () => {
  assert.deepEqual(pathCandidates('.claude/skills/release', [], 'initials'), [
    '.claude/skills/release',
    '.c/skills/release',
    '.c/s/release',
    '…/release',
  ]);
});

test('a folder that tells two paths apart is not dropped', () => {
  assert.equal(pathCandidates(DEEP, [TWIN], 'start').at(-1), '…/web-dashboard/…/invoice-table');
  assert.equal(pathCandidates(DEEP, [TWIN], 'middle').at(-1), '…/web-dashboard/…/invoice-table');
});

test('initials: a folder with the same first letter as its twin stays whole', () => {
  assert.ok(pathCandidates('web-app/src/x', ['web-api/src/x'], 'initials').includes('web-app/s/x'));
  assert.equal(pathCandidates('web-app/src/x', ['web-api/src/x'], 'initials').includes('w/s/x'), false);
});

test('a trailing slash is kept, and a single name is left alone', () => {
  assert.equal(pathCandidates('a/b/gone/', [], 'start').at(-1), '…/gone/');
  assert.deepEqual(pathCandidates('docs', ['a/docs'], 'middle'), ['docs']);
});

test('the path itself among its peers does not keep it from being shortened', () => {
  assert.equal(pathCandidates(DEEP, [DEEP, `${DEEP}/`], 'start').at(-1), '…/invoice-table');
});

test('only the first letters style reads a letter as the start of a longer name', () => {
  assert.ok(pathCandidates('z/a/x', ['y/abc/x'], 'start').includes('…/a/x'));
});
