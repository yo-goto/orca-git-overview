import fc from 'fast-check';
import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  matchingRevocation,
  parseRevocations,
  revokesPath,
  sameRevocation,
  type Revocation,
} from '../../src/core/git/revocation';
import { initialState, update } from '../../src/core/panel/model';
import { emptyReason } from '../../src/core/repo/repotree';

const segment = fc.stringMatching(/^[a-z]{1,12}$/);
const paths = fc.array(segment, { minLength: 1, maxLength: 5 }).map((parts) => '/' + parts.join('/'));

test('invariant: revocation-empty-list-explained-any-order: the empty list explains revoked trust regardless of the order of skipped repositories', () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom('outside-trusted', 'risky-config', 'trust-revoked')), (reasons) => {
      const skipped = [...reasons, 'trust-revoked'].map((reason) => ({ reason }));
      const scan = { blocked: '', root: '/root', source: 'workspace:root', skipped };
      assert.equal(emptyReason(scan), 'revokedRepos');
      assert.equal(emptyReason({ ...scan, skipped: [...skipped].reverse() }), 'revokedRepos');
    }),
  );
});

test('invariant: revocation-subtree-covers-descendants-only: a subtree revocation covers descendants, without matching adjacent folder names', () => {
  fc.assert(
    fc.property(paths, segment, (path, child) => {
      const rule: Revocation = { scope: 'tree', path };
      assert.ok(revokesPath(rule, path));
      assert.ok(revokesPath(rule, path + '/' + child));
      assert.equal(revokesPath(rule, path + '-other'), false);
    }),
  );
});

test('invariant: revocation-worktree-does-not-propagate: individual worktree revocation never propagates through the common directory', () => {
  fc.assert(
    fc.property(paths, (path) => {
      const rule: Revocation = { scope: 'repo', path };
      assert.equal(matchingRevocation([rule], path + '/child', '/shared/.git'), undefined);
      assert.equal(matchingRevocation([rule], path, '/shared/.git'), rule);
    }),
  );
});

test('invariant: revocation-repository-follows-common-dir: repository revocation follows the common directory wherever the worktree lives', () => {
  fc.assert(
    fc.property(paths, paths, (path, commonDir) => {
      const rule: Revocation = { scope: 'repository', path, commonDir, worktrees: [path] };
      assert.equal(matchingRevocation([rule], path + '/elsewhere', commonDir), rule);
      assert.equal(matchingRevocation([rule], path + '/elsewhere', commonDir + '-other'), undefined);
      assert.deepEqual(parseRevocations(JSON.parse(JSON.stringify([rule]))), [rule]);
    }),
  );
});

test('invariant: revocation-explicit-clears-only-that-repo: explicit revocation removes selection and fetching state without changing unrelated repos', () => {
  fc.assert(
    fc.property(fc.uniqueArray(paths, { minLength: 1, maxLength: 10 }), (all) => {
      const selected = all[0]!;
      const repos = all.map((path) => ({ name: path, path, error: 'fixture' }));
      const state = { ...initialState, repos, selected, fetching: new Set(all) };
      const after = update(state, { type: 'trustRevoked', paths: [selected] });
      assert.equal(after.selected, undefined);
      assert.equal(after.graph, undefined);
      assert.equal(after.hist, undefined);
      assert.deepEqual(after.repos, repos.slice(1));
      assert.deepEqual([...after.fetching], all.slice(1));
      assert.deepEqual(update(after, { type: 'trustRevoked', paths: [selected] }), after);
    }),
  );
});

test('invariant: revocation-rejects-invalid-rules: invalid rule types and relative paths cannot become revocations', () => {
  assert.deepEqual(
    parseRevocations([
      { scope: 'tree', path: 'relative' },
      { scope: 'unknown', path: '/ok' },
      { scope: 'repository', path: '/ok' },
    ]),
    [],
  );
});

test('invariant: revocation-restoration-identifies-same-rule: restoration identifies the same rule after serialization and changes to discovered worktrees', () => {
  fc.assert(
    fc.property(paths, paths, fc.array(paths), (path, commonDir, worktrees) => {
      const rule: Revocation = { scope: 'repository', path, commonDir };
      const saved = parseRevocations([{ ...rule, worktrees }])[0]!;
      assert.ok(saved.scope === 'repository');
      assert.ok(sameRevocation(rule, saved));
      assert.equal(sameRevocation(rule, { ...saved, commonDir: commonDir + '-other' }), false);
      assert.equal(sameRevocation(rule, { scope: 'repo', path }), false);
    }),
  );
});
