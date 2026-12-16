import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { SkippedRepo } from '../../src/protocol/protocol';

import { initialState, update, type PanelState } from '../../src/core/panel/model';
import { noticeOpen, skipKey } from '../../src/core/panel/skipped';

// Few values, some equal to a reason, so that two entries often share their joined text
const text = fc.oneof(fc.string(), fc.constantFrom('', 'bad-git'));
const skip: fc.Arbitrary<SkippedRepo> = fc.record({
  name: fc.constant('r'),
  path: text,
  reason: fc.constantFrom('outside-trusted' as const, 'bad-git' as const, 'risky-config' as const),
  detail: text,
});
const scanned = (s: PanelState, skipped: readonly SkippedRepo[]): PanelState => ({ ...s, skipped });

test('invariant: skipped-close-never-reopened-by-dismissed: skippedClose: closes the notice, and no list made of dismissed entries opens it again', () => {
  fc.assert(
    fc.property(fc.array(skip), fc.array(skip), (first, second) => {
      let s = update(scanned(initialState, first), { type: 'skippedClose' });
      assert.equal(noticeOpen(s), false);
      s = update(scanned(s, second), { type: 'skippedClose' });
      assert.equal(noticeOpen(scanned(s, [...first, ...second])), false);
    }),
  );
});

test('invariant: skipped-new-entry-opens-notice: noticeOpen: an entry that differs from every dismissed one opens the notice', () => {
  fc.assert(
    fc.property(fc.array(skip), skip, (dismissed, next) => {
      fc.pre(dismissed.every((r) => r.path !== next.path || r.reason !== next.reason || r.detail !== next.detail));
      const s = update(scanned(initialState, dismissed), { type: 'skippedClose' });
      assert.equal(noticeOpen(scanned(s, [...dismissed, next])), true);
    }),
  );
});

test('invariant: skipped-key-distinguishes-field-splits: skipKey: tells apart entries that differ only in where the fields split', () => {
  fc.assert(
    fc.property(skip, skip, (a, b) => {
      const same = a.path === b.path && a.reason === b.reason && a.detail === b.detail;
      assert.equal(skipKey(a) === skipKey(b), same);
    }),
  );
});
