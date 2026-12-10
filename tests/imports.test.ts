import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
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

// Where each top-level directory may import from. `type:` targets only through `import type`.
// `src` and `shared` are the layout before the core/shell split, and go away with it.
const ALLOWED: Record<string, string[]> = {
  core: ['core', 'type:protocol'],
  protocol: ['protocol'],
  dom: ['dom', 'core', 'vendor', 'type:protocol'],
  worker: ['worker', 'core', 'protocol', 'node', 'orca'],
  panel: ['panel', 'core', 'dom', 'protocol', 'vendor', 'orca', 'shared', 'src'],
  editor: ['editor', 'core', 'dom', 'protocol', 'vendor', 'orca', 'shared'],
  src: ['src', 'shared', 'core', 'protocol', 'node', 'orca'],
  shared: ['shared', 'core', 'vendor', 'type:src', 'type:protocol'],
};

const sources = Object.keys(ALLOWED)
  .filter((dir) => existsSync(join(ROOT, dir)))
  .flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => join(ROOT, dir, f)),
  );

function importTarget(file: string, spec: string): string {
  if (spec.startsWith('.')) return relative(ROOT, join(dirname(file), spec)).split(sep)[0]!;
  if (spec.startsWith('node:')) return 'node';
  if (spec === 'orca' || spec.startsWith('orca/')) return 'orca';
  return spec;
}

function forbiddenImports(file: string, text: string): string[] {
  const layer = relative(ROOT, file).split(sep)[0]!;
  const allowed = ALLOWED[layer] ?? [];
  const broken: string[] = [];
  for (const [statement, spec] of text.matchAll(
    /(?:^(?:import|export)\b[^;']*?from|\bimport\s*\(|^import)\s*'([^']+)'/gm,
  )) {
    const target = importTarget(file, spec!);
    const typeOnly = /^(?:import|export) type /.test(statement);
    if (allowed.includes(target) || (typeOnly && allowed.includes(`type:${target}`))) continue;
    broken.push(`${relative(ROOT, file)}: ${spec}`);
  }
  return broken;
}

test('every relative import resolves the way Orca loads plugin files', () => {
  const broken: string[] = [];
  for (const file of sources) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      if (!candidates(join(dirname(file), spec!)).some((c) => existsSync(c))) broken.push(`${file}: ${spec}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every layer imports only what its row of ALLOWED lists', () => {
  assert.deepEqual(
    sources.flatMap((file) => forbiddenImports(file, readFileSync(file, 'utf8'))),
    [],
  );
});

test('the layer check rejects a forbidden import', () => {
  assert.deepEqual(forbiddenImports(join(ROOT, 'core/x.ts'), "import { S } from '../panel/state';"), [
    'core/x.ts: ../panel/state',
  ]);
  assert.deepEqual(forbiddenImports(join(ROOT, 'core/x.ts'), "import { readFile } from 'node:fs';"), [
    'core/x.ts: node:fs',
  ]);
  assert.deepEqual(forbiddenImports(join(ROOT, 'core/x.ts'), "import { type A } from '../protocol/protocol';"), [
    'core/x.ts: ../protocol/protocol',
  ]);
  assert.deepEqual(forbiddenImports(join(ROOT, 'core/x.ts'), "import type { A } from '../protocol/protocol';"), []);
  assert.deepEqual(forbiddenImports(join(ROOT, 'worker/x.ts'), "import { h } from '../panel/dom';"), [
    'worker/x.ts: ../panel/dom',
  ]);
  assert.deepEqual(forbiddenImports(join(ROOT, 'docs/x.ts'), "import { h } from '../panel/dom';"), [
    'docs/x.ts: ../panel/dom',
  ]);
});
