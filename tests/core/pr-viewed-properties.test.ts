import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { PrFile } from '../../src/protocol/protocol';

import { initialState, update, viewedKey, type PanelState } from '../../src/core/panel/model';
import { loaded } from '../../src/core/remote';

const ids = fc.constantFrom('a', 'b', 'c');

const file = fc.record({
  path: ids,
  statusLetter: fc.constant('M'),
  additions: fc.nat(9),
  deletions: fc.nat(9),
  viewed: fc.constantFrom('unviewed' as const, 'viewed' as const, 'changed' as const),
});

const withPr = (files: readonly PrFile[]): PanelState => ({
  ...initialState,
  pr: loaded({
    ok: true,
    pr: {
      id: 'PR_1',
      number: 1,
      title: 't',
      state: 'open',
      isDraft: false,
      url: 'https://github.com/o/r/pull/1',
      baseRefName: 'main',
      headRefName: 'x',
      baseRefOid: 'c'.repeat(40),
      headRefOid: 'a'.repeat(40),
      totalFiles: files.length,
      files,
      commits: [],
      body: '',
      checks: [],
    },
  }),
});

test('invariant: pr-viewed-answer: a viewed mark changes only its file, only on success, and leaves nothing pending', () => {
  fc.assert(
    fc.property(fc.uniqueArray(file, { selector: (f) => f.path }), ids, fc.boolean(), fc.boolean(), (...args) => {
      const [files, path, viewed, ok] = args;
      const before = withPr(files);
      const sent = update(before, { type: 'prViewing', id: 'PR_1', file: path, viewed });
      assert.equal(sent.pr, before.pr);
      assert.equal(sent.prViewing.get(viewedKey('PR_1', path)), viewed);
      const after = update(sent, { type: 'prViewed', id: 'PR_1', file: path, ok });
      assert.equal(after.prViewing.size, 0);
      assert.ok(after.pr.type === 'ready' && after.pr.value.ok);
      const expected = files.map((f) => (ok && f.path === path ? { ...f, viewed: viewed ? 'viewed' : 'unviewed' } : f));
      assert.deepEqual(after.pr.value.pr.files, expected);
    }),
  );
});
