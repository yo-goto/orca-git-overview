import assert from 'node:assert/strict';
import { test } from 'vitest';

import { DARK, LIGHT, SVG } from '../../src/core/fileicon/data';
import { fileIconName, folderIconName } from '../../src/core/fileicon/fileicon';

test('fileIconName: an exact file name wins over its extension', () => {
  assert.equal(fileIconName(DARK, 'package.json'), 'nodejs');
  assert.equal(fileIconName(DARK, 'other.json'), 'json');
});

test('fileIconName: only the last path segment is matched', () => {
  assert.equal(fileIconName(DARK, 'web/package.json'), 'nodejs');
  assert.equal(fileIconName(DARK, 'package.json/x.ts'), 'typescript');
});

test('fileIconName: a compound extension beats the simple one', () => {
  assert.equal(fileIconName(DARK, 'src/x.d.ts'), 'typescript-def');
  assert.equal(fileIconName(DARK, 'a.test.tsx'), 'test-jsx');
  assert.equal(fileIconName(DARK, 'app.js.map'), 'javascript-map');
  assert.equal(fileIconName(DARK, 'x.ts'), 'typescript');
});

test('fileIconName: names and extensions match without regard to case', () => {
  assert.equal(fileIconName(DARK, 'README.md'), 'readme');
  assert.equal(fileIconName(DARK, 'Dockerfile'), 'docker');
  assert.equal(fileIconName(DARK, 'Main.TS'), 'typescript');
});

test('fileIconName: unknown names fall back to the file icon', () => {
  for (const name of ['notes.unknownext', 'noext', 'constructor', '__proto__', 'x.constructor', 'x.__proto__'])
    assert.equal(fileIconName(DARK, name), 'file', name);
});

test('folderIconName: known folders have their own icon, open or closed', () => {
  assert.equal(folderIconName(DARK, 'src', false), 'folder-src');
  assert.equal(folderIconName(DARK, 'src', true), 'folder-src-open');
  assert.equal(folderIconName(DARK, 'Docs', false), 'folder-docs');
});

test('folderIconName: a merged folder chain takes the icon of its last folder', () => {
  assert.equal(folderIconName(DARK, 'packages/core/src', false), 'folder-src');
});

test('folderIconName: other folders use the plain folder icons', () => {
  assert.equal(folderIconName(DARK, 'stuff', false), 'folder');
  assert.equal(folderIconName(DARK, 'stuff', true), 'folder-open');
  assert.equal(folderIconName(DARK, 'constructor', false), 'folder');
});

test('light theme: icons drawn for dark backgrounds switch to their light variant', () => {
  assert.equal(fileIconName(DARK, 'pnpm-lock.yaml'), 'pnpm');
  assert.equal(fileIconName(LIGHT, 'pnpm-lock.yaml'), 'pnpm_light');
  assert.equal(fileIconName(DARK, 'Cargo.toml'), 'toml');
  assert.equal(fileIconName(LIGHT, 'Cargo.toml'), 'toml_light');
  assert.equal(fileIconName(LIGHT, 'x.ts'), 'typescript');
});

test('every icon a theme can return has SVG markup', () => {
  for (const theme of [DARK, LIGHT]) {
    const names = [
      theme.file,
      theme.folder,
      theme.folderOpen,
      ...[theme.fileNames, theme.fileExtensions, theme.folderNames, theme.folderNamesExpanded].flatMap(Object.values),
    ];
    for (const name of names) assert.match(SVG[name] ?? '', /^<svg[\s>]/, name);
  }
});
