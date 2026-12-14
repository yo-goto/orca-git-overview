import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');
const DIRS = ['panel', 'panel/tabs', 'dom', 'editor', 'core', 'core/graph', 'core/fileicon'];
const PALETTES = new Set(['core/fileicon/data.ts', 'core/graph/layout.ts']);
const CHECKED_BY_STYLELINT = 'panel/style.ts';
const COLOR = /(?<![\w-])#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/g;

const byName = (a: string | undefined, b: string | undefined): number => (a ?? '').localeCompare(b ?? '');

const sources = (): string[] =>
  DIRS.flatMap((dir) =>
    readdirSync(join(SRC, dir))
      .filter((f) => f.endsWith('.ts'))
      .map((f) => `${dir}/${f}`),
  ).filter((f) => !PALETTES.has(f) && f !== CHECKED_BY_STYLELINT);

const strayColors = (text: string): string[] => {
  const found: string[] = [];
  for (const m of text.matchAll(COLOR)) {
    const before = text.slice(0, m.index);
    const decl = before.slice(Math.max(before.lastIndexOf(';'), before.lastIndexOf('{')) + 1);
    if (!/^\s*--[\w-]+\s*:/.test(decl)) found.push(`${m[0]} in "${decl.trim().slice(-60)}"`);
  }
  return found;
};

test('strayColors: colors are allowed only as the value of a custom property', () => {
  assert.deepEqual(strayColors(':root { --red:#f00; --bg:rgba(1,2,3,.2) }'), []);
  assert.equal(strayColors('.a { color:#f00 }').length, 1);
  assert.equal(strayColors('.a { --x:1; background:rgba(1,2,3,.2) }').length, 1);
  assert.deepEqual(strayColors("probe.style.background = 'var(--x)'; // not rgb()"), []);
});

test('tokens: panel, dom, editor and core code use color tokens, not literals', () => {
  const stray = sources().flatMap((f) => strayColors(readFileSync(join(SRC, f), 'utf8')).map((s) => `${f}: ${s}`));
  assert.deepEqual(stray, []);
});

const ORCA_COLORS = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
];

test('preview: the fake Orca sets every theme color Orca gives a panel, in both themes', () => {
  const text = readFileSync(join(ROOT, 'tools/preview/fake-orca.ts'), 'utf8');
  for (const theme of ['DARK', 'LIGHT']) {
    const block = new RegExp(`const ${theme}[^{]*\\{([^}]*)\\}`).exec(text)?.[1] ?? '';
    const keys = [...block.matchAll(/^\s*'?([\w-]+)'?:/gm)].map((m) => m[1]);
    assert.deepEqual([...keys].sort(byName), [...ORCA_COLORS].sort(byName), theme);
  }
});
