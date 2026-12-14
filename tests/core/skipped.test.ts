import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { SkippedRepo } from '../../src/protocol/protocol';

import { noticeOpen, skipKey } from '../../src/core/panel/skipped';

const skip: SkippedRepo = { name: 'a', path: '/w/a', reason: 'risky-config', detail: 'core.fsmonitor' };
const closed = { skipped: [skip], skipSeen: new Set([skipKey(skip)]), skippedOpen: false };

test('noticeOpen: closed while every skipped repo was already dismissed', () => {
  assert.equal(noticeOpen(closed), false);
});

test('noticeOpen: open for a new path, reason or detail, or on request', () => {
  for (const change of [{ path: '/w/b' }, { reason: 'bad-git' as const }, { detail: 'diff.external' }])
    assert.equal(noticeOpen({ ...closed, skipped: [{ ...skip, ...change }] }), true);
  assert.equal(noticeOpen({ ...closed, skippedOpen: true }), true);
});

test('noticeOpen: nothing skipped, nothing to show', () => {
  assert.equal(noticeOpen({ ...closed, skipped: [], skippedOpen: true }), false);
});
