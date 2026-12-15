import assert from 'node:assert/strict';
import { test } from 'vitest';

import { isDeletedDiff, openableRepo, parsePayload } from '../../src/core/diff/diff';

const MODIFIED = '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new';
const DELETED = 'deleted file mode 100644\n--- a/x\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-one\n-two';
const DELETED_EMPTY = 'diff --git a/x b/x\ndeleted file mode 100644\nindex e69de29..0000000';

test('isDeletedDiff: a diff with only removed lines is a deletion', () => {
  assert.equal(isDeletedDiff(DELETED), true);
  assert.equal(isDeletedDiff(DELETED.replace('deleted file mode 100644\n', '')), true);
});

test('isDeletedDiff: an empty file deleted has no lines but git says so', () => {
  assert.equal(isDeletedDiff(DELETED_EMPTY), true);
});

test('isDeletedDiff: modified, added, binary and empty diffs are not deletions', () => {
  assert.equal(isDeletedDiff(MODIFIED), false);
  assert.equal(isDeletedDiff('--- /dev/null\n+++ b/x\n@@ -0,0 +1 @@\n+new'), false);
  assert.equal(isDeletedDiff('Binary files a/x and b/x differ'), false);
  assert.equal(isDeletedDiff(''), false);
});

test('isDeletedDiff: file content that looks like the git header does not count', () => {
  assert.equal(isDeletedDiff('@@ -1 +1 @@\n-old\n+deleted file mode 100644'), false);
});

test('openableRepo: gives the repository only when the file can still be opened', () => {
  const base = { title: 't', file: 'x', diff: MODIFIED };
  assert.equal(openableRepo({ ...base, repoPath: '/r' }), '/r');
  assert.equal(openableRepo(base), undefined);
  assert.equal(openableRepo({ ...base, repoPath: '' }), undefined);
  assert.equal(openableRepo({ ...base, repoPath: '/r', missing: true }), undefined);
  assert.equal(openableRepo({ ...base, repoPath: '/r', diff: DELETED }), undefined);
});

test('parsePayload: repoPath and missing are optional but must have the right type', () => {
  const base = { title: 't', file: 'x', diff: '' };
  assert.deepEqual(parsePayload(JSON.stringify({ ...base, repoPath: '/r', missing: false })), {
    ...base,
    repoPath: '/r',
    missing: false,
  });
  assert.deepEqual(parsePayload(JSON.stringify(base)), base);
  assert.equal(parsePayload(JSON.stringify({ ...base, repoPath: 1 })), undefined);
  assert.equal(parsePayload(JSON.stringify({ ...base, missing: 'no' })), undefined);
});
