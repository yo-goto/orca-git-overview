import assert from 'node:assert/strict';
import { test } from 'vitest';

import { DICTIONARY, t, type Key } from '../../src/core/i18n/i18n';

const placeholders = (s: string): string[] =>
  [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort((a, b) => a.localeCompare(b));

test('every text is non-empty and no singular form needs a variable its plural form lacks', () => {
  for (const [key, text] of Object.entries(DICTIONARY)) {
    assert.ok(text.length > 0, `empty text in "${key}"`);
    const singular = `${key}1`;
    if (singular in DICTIONARY) {
      const allowed = new Set(placeholders(text));
      for (const name of placeholders(DICTIONARY[singular as Key]))
        assert.ok(allowed.has(name), `"${singular}" uses {${name}}, which "${key}" does not`);
    }
  }
});

test('t substitutes the placeholders', () => {
  assert.equal(t('fetchOk', { total: 5, ms: 42 }), 'Fetch ok on 5 repos in 42 ms');
  assert.equal(t('nFiles', { n: 3 }), '3 files');
});

test('t uses the singular form when the count (n or total) is 1', () => {
  assert.equal(t('nFiles', { n: 1 }), '1 file');
  assert.equal(t('nFiles', { n: 0 }), '0 files');
  assert.equal(t('fetchOk', { total: 1, ms: 9 }), 'Fetch ok on 1 repo in 9 ms');
});
