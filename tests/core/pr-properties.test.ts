import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  prFileDiff,
  unpushedCount,
  parsePrFilePages,
  parsePullRequest,
  pullRequestStatus,
  pullRequestOutcome,
  type GhResult,
  checkSummary,
  countChecks,
  lineTotals,
  prDescriptionMarkdown,
} from '../../src/core/pr';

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
            id: 'PR_x',
            number,
            title,
            state: st,
            isDraft,
            url: 'https://github.com/o/r/pull/1',
            baseRefName: 'main',
            headRefName: 'x',
            baseRefOid: 'c'.repeat(40),
            headRefOid: 'a'.repeat(40),
            commits: [],
            changedFiles: 0,
            statusCheckRollup: rollup,
            body: title,
          }),
        );
        assert.ok(r.ok);
        assert.equal(r.value.number, number);
        assert.equal(r.value.title, title);
        assert.equal(r.value.checks.length, rollup.length);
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
          id: 'PR_x',
          number: 1,
          title: 't',
          state: 'OPEN',
          isDraft: false,
          url: 'u',
          baseRefName: 'main',
          headRefName: 'x',
          baseRefOid: 'c'.repeat(40),
          headRefOid: 'a'.repeat(40),
          commits: [],
          changedFiles: 0,
          statusCheckRollup: [...before, failing, ...after],
        }),
      );
      assert.ok(r.ok && checkSummary(r.value.checks) === 'failing');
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

test('invariant: pr-draft-preserves-terminal-state: a draft flag cannot hide a closed or merged state', () => {
  fc.assert(
    fc.property(fc.constantFrom('closed' as const, 'merged' as const), fc.boolean(), (state, isDraft) => {
      assert.equal(pullRequestStatus({ state, isDraft }), state);
    }),
  );
});

test('invariant: pr-diff-file-isolation: choosing a quoted file never includes another file', () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom('a', ' ', 'b', '日', '"', '\t'), { minLength: 1, maxLength: 30 }), (chars) => {
      const file = `dir/${chars.join('')}`;
      const header = `diff --git ${JSON.stringify(`a/${file}`)} ${JSON.stringify(`b/${file}`)}\n`;
      const patch = `${header}--- ${JSON.stringify(`a/${file}`)}\n+++ ${JSON.stringify(`b/${file}`)}\n@@ -1 +1 @@\n-x\n+y\n`;
      const other = 'diff --git a/other b/other\n--- a/other\n+++ b/other\n@@ -1 +1 @@\n-a\n+b\n';
      assert.equal(prFileDiff(other + patch + other, file), patch);
      assert.equal(prFileDiff(other + patch, 'missing'), undefined);
    }),
  );
});

test('invariant: pr-unpushed-count-roundtrip: nonnegative commit counts survive parsing', () => {
  fc.assert(fc.property(fc.nat(), (count) => assert.equal(unpushedCount(`${count}\n`), count)));
});

const apiFile = fc.record({
  path: fc.string(),
  changeType: fc.constant('MODIFIED'),
  additions: fc.nat(1000),
  deletions: fc.nat(1000),
  viewerViewedState: fc.constantFrom('UNVIEWED', 'VIEWED', 'DISMISSED'),
});

test('invariant: pr-file-pages-order: file pagination preserves every path in page order', () => {
  fc.assert(
    fc.property(fc.array(fc.array(apiFile)), (pages) => {
      const result = parsePrFilePages(
        JSON.stringify(pages.map((nodes) => ({ data: { repository: { pullRequest: { files: { nodes } } } } }))),
      );
      assert.ok(result.ok);
      assert.deepEqual(
        result.value.map((file) => file.path),
        pages.flat().map((file) => file.path),
      );
    }),
  );
});

test('invariant: pr-line-totals-split: totals of two file lists add up to the totals of both together', () => {
  const files = fc.array(
    fc.record({
      path: fc.string(),
      statusLetter: fc.constant('M'),
      additions: fc.nat(1000),
      deletions: fc.nat(1000),
      viewed: fc.constant('unviewed' as const),
    }),
  );
  fc.assert(
    fc.property(files, files, (a, b) => {
      const [left, right, both] = [lineTotals(a), lineTotals(b), lineTotals([...a, ...b])];
      assert.equal(both.additions, left.additions + right.additions);
      assert.equal(both.deletions, left.deletions + right.deletions);
      const swapped = lineTotals(a.map((f) => ({ ...f, additions: f.deletions, deletions: f.additions })));
      assert.deepEqual(swapped, { additions: left.deletions, deletions: left.additions });
    }),
  );
});

test('invariant: pr-check-counts-cover: every check is counted once and the summary agrees with the counts', () => {
  const checks = fc.array(
    fc.record({
      name: fc.string(),
      state: fc.constantFrom('passing' as const, 'pending' as const, 'failing' as const),
    }),
  );
  fc.assert(
    fc.property(checks, (list) => {
      const n = countChecks(list);
      assert.equal(n.passing + n.pending + n.failing, list.length);
      const summary = checkSummary(list);
      assert.equal(summary === 'failing', n.failing > 0);
      assert.equal(summary === 'none', list.length === 0);
      assert.equal(summary === 'passing', list.length > 0 && n.passing === list.length);
    }),
  );
});

test('invariant: pr-description-markdown: any title and body become one heading and LF text', () => {
  const lines = fc.array(fc.constantFrom('a', ' ', '#', '\r', '\n', '\r\n')).map((parts) => parts.join(''));
  fc.assert(
    fc.property(lines, lines, fc.string(), (title, body, noise) => {
      assert.equal(typeof prDescriptionMarkdown(noise, 1).ok, 'boolean');
      const r = prDescriptionMarkdown(JSON.stringify({ title, body }), 7);
      assert.ok(r.ok && r.value.startsWith('# ') && r.value.endsWith('\n') && !r.value.includes('\r'));
      assert.match(r.value.split('\n')[0] ?? '', /\(#7\)/);
    }),
  );
});
