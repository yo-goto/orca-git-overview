import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const manifest: { contributes: { settings: { key: string }[] } } = JSON.parse(
  readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'),
);

test('the manifest offers no language setting, because the panel is English only', () => {
  assert.equal(
    manifest.contributes.settings.some((s) => s.key === 'language'),
    false,
  );
});
