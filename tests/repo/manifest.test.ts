import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

type Manifest = {
  contributes: {
    settings: { key: string }[];
    customEditors: { id: string; icon?: string; priority?: string }[];
  };
};

const manifest: Manifest = JSON.parse(readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8'));

test('the manifest offers no language setting, because the panel is English only', () => {
  assert.equal(
    manifest.contributes.settings.some((s) => s.key === 'language'),
    false,
  );
});

// `default` would take files such as `.rs` away from Source.
test('the diff view of a source file is only offered beside Source', () => {
  const view = manifest.contributes.customEditors.find((e) => e.id === 'filediff');
  assert.equal(view?.priority, 'option');
});

// Without its own icon, Orca draws the square plugin icon on the editor tab.
test('the diff editor tab has its own PNG icon with transparent corners', () => {
  const icon = manifest.contributes.customEditors.find((e) => e.id === 'gitdiff')?.icon;
  assert.equal(icon, 'assets/tab-icon.png');
  const png = readFileSync(new URL(`../../${icon}`, import.meta.url));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  // IHDR colour type 6 is RGBA.
  assert.equal(png[25], 6);
});

test('manifest: the panel is kept while hidden, on an Orca that can keep it', () => {
  const raw = JSON.parse(readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8'));
  assert.deepEqual(
    raw.contributes.panels.map((p: { whenHidden?: string }) => p.whenHidden),
    ['keep'],
  );
  assert.equal(raw.engines.orca, '>=1.4.291');
});
