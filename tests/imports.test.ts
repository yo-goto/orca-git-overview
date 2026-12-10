import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..');
const EXTS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs'];
const SWAP: Record<string, string[]> = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'] };

function candidates(path: string): string[] {
  const ext = extname(path).toLowerCase();
  const stem = path.slice(0, path.length - ext.length);
  return [
    ...(ext ? [path] : []),
    ...(SWAP[ext] ?? []).map((e) => stem + e),
    ...(ext ? [] : EXTS.map((e) => path + e)),
    ...EXTS.map((e) => join(path, `index${e}`)),
  ];
}

const sources = ['src', 'panel', 'editor', 'shared'].flatMap((dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(ROOT, dir, f)),
);

test('every relative import resolves the way Orca loads plugin files', () => {
  const broken: string[] = [];
  for (const file of sources) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      if (!candidates(join(dirname(file), spec!)).some((c) => existsSync(c))) broken.push(`${file}: ${spec}`);
    }
  }
  assert.deepEqual(broken, []);
});
