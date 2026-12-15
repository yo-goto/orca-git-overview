import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import { parsePullRequest, pullRequestOutcome, type GhResult } from '../../src/core/pr';

test('invariant: pr-parse-total: parsing any text returns a result and never throws', () => {
  fc.assert(
    fc.property(fc.string(), (text) => {
      const r = parsePullRequest(text);
      assert.ok(r.ok ? r.value.number !== undefined : r.error.type === 'invalid-json' || r.error.type === 'malformed');
    }),
  );
});

test('invariant: pr-parse-json-total: parsing any JSON value returns a result and never throws', () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      const r = parsePullRequest(JSON.stringify(value));
      assert.equal(typeof r.ok, 'boolean');
    }),
  );
});

const state = fc.constantFrom('OPEN', 'CLOSED', 'MERGED');
const check = fc.oneof(
  fc.record({ __typename: fc.constant('CheckRun'), status: fc.string(), conclusion: fc.string() }),
  fc.record({ __typename: fc.constant('StatusContext'), state: fc.string() }),
  fc.jsonValue(),
);

test('invariant: pr-parse-valid-always-ok: a well-formed pull request parses whatever the check rollup holds', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1 }),
      fc.string(),
      state,
      fc.boolean(),
      fc.array(check),
      (number, title, st, isDraft, rollup) => {
        const r = parsePullRequest(
          JSON.stringify({
            number,
            title,
            state: st,
            isDraft,
            url: 'https://github.com/o/r/pull/1',
            baseRefName: 'main',
            headRefName: 'x',
            statusCheckRollup: rollup,
          }),
        );
        assert.ok(r.ok);
        assert.equal(r.value.number, number);
        assert.equal(r.value.title, title);
      },
    ),
  );
});

test('invariant: pr-checks-failure-dominates: one failing check makes the summary failing', () => {
  fc.assert(
    fc.property(fc.array(check), fc.array(check), (before, after) => {
      const failing = { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' };
      const r = parsePullRequest(
        JSON.stringify({
          number: 1,
          title: 't',
          state: 'OPEN',
          isDraft: false,
          url: 'u',
          baseRefName: 'main',
          headRefName: 'x',
          statusCheckRollup: [...before, failing, ...after],
        }),
      );
      assert.ok(r.ok && r.value.checks === 'failing');
    }),
  );
});

const ghResult: fc.Arbitrary<GhResult> = fc.oneof(
  fc.constant<GhResult>({ type: 'missing' }),
  fc.record({ type: fc.constant('ran' as const), stdout: fc.string() }),
  fc.record({ type: fc.constant('failed' as const), code: fc.anything(), stderr: fc.string() }),
);

test('invariant: pr-outcome-ok-only-when-gh-ran: an outcome is a success only for output that gh printed and that parses', () => {
  fc.assert(
    fc.property(ghResult, (result) => {
      const outcome = pullRequestOutcome(result);
      if (outcome.ok) {
        assert.equal(result.type, 'ran');
        assert.ok(parsePullRequest(result.type === 'ran' ? result.stdout : '').ok);
      }
      if (result.type === 'missing') assert.equal(!outcome.ok && outcome.reason, 'gh-missing');
    }),
  );
});
