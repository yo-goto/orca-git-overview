import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { test } from 'vitest';

import { HAS_PROJECT_NOTES, rationaleExists, rationalePaths } from './rationale';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');
const EXTS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs'];
const SWAP: Record<string, string[]> = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'] };

const candidates = (path: string): string[] => {
  const ext = extname(path).toLowerCase();
  const stem = path.slice(0, path.length - ext.length);
  return [
    ...(ext ? [path] : []),
    ...(SWAP[ext] ?? []).map((e) => stem + e),
    ...(ext ? [] : EXTS.map((e) => path + e)),
    ...EXTS.map((e) => join(path, `index${e}`)),
  ];
};

// Where each directory under src/ may import from. `type:` targets only through `import type`.
const ALLOWED: Record<string, string[]> = {
  core: ['core', 'type:protocol'],
  protocol: ['protocol'],
  dom: ['dom', 'core', 'vendor', 'type:protocol'],
  worker: ['worker', 'core', 'protocol', 'node', 'orca'],
  panel: ['panel', 'core', 'dom', 'protocol', 'vendor', 'orca'],
  editor: ['editor', 'core', 'dom', 'protocol', 'vendor', 'orca'],
};

const sources = Object.keys(ALLOWED).flatMap((dir) =>
  readdirSync(join(SRC, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(SRC, dir, f)),
);

const importTarget = (file: string, spec: string): string => {
  if (spec.startsWith('.')) {
    const path = join(dirname(file), spec);
    const inSrc = relative(SRC, path);
    // vendor/ sits next to src/, not inside it.
    return (inSrc.startsWith('..') ? relative(ROOT, path) : inSrc).split(sep)[0]!;
  }
  if (spec.startsWith('node:')) return 'node';
  if (spec === 'orca' || spec.startsWith('orca/')) return 'orca';
  return spec;
};

const forbiddenImports = (file: string, text: string): string[] => {
  const layer = relative(SRC, file).split(sep)[0]!;
  const allowed = ALLOWED[layer] ?? [];
  const broken: string[] = [];
  for (const [statement, spec] of text.matchAll(
    /(?:^(?:import|export)\b[^;']*?from|\bimport\s*\(|^import)\s*'([^']+)'/gm,
  )) {
    const target = importTarget(file, spec!);
    const typeOnly = /^(?:import|export) type /.test(statement);
    if (allowed.includes(target) || (typeOnly && allowed.includes(`type:${target}`))) continue;
    broken.push(`${relative(SRC, file)}: ${spec}`);
  }
  return broken;
};

const WHY = 'Why: ../docs/repo-deck/issues/dev/core-shell-restructure.md';

const assertNoBroken = (broken: readonly string[], what: string): void =>
  assert.deepEqual(broken, [], `${what}\n${WHY}`);

test('every relative import resolves the way Orca loads plugin files', () => {
  const broken: string[] = [];
  for (const file of sources) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
      if (!candidates(join(dirname(file), spec!)).some((c) => existsSync(c))) broken.push(`${file}: ${spec}`);
    }
  }
  assertNoBroken(broken, 'These relative imports do not resolve the way Orca loads plugin files.');
});

test('every layer imports only what its row of ALLOWED lists', () => {
  assertNoBroken(
    sources.flatMap((file) => forbiddenImports(file, readFileSync(file, 'utf8'))),
    'These imports go against the layer rows of ALLOWED.',
  );
});

const failureMessage = (): string => {
  try {
    assertNoBroken(['core/x.ts: ../panel/state'], 'x');
  } catch (e) {
    assert.ok(e instanceof Error);
    return e.message;
  }
  return assert.fail('assertNoBroken did not throw');
};

test('imports: failure messages point to their rationale', () => {
  assert.notDeepEqual(rationalePaths(failureMessage()), []);
});

test.skipIf(!HAS_PROJECT_NOTES)('imports: rationale references point to existing files', () => {
  for (const path of rationalePaths(failureMessage())) assert.ok(rationaleExists(path), `${path} does not exist`);
});

test('the layer check rejects a forbidden import', () => {
  assert.deepEqual(forbiddenImports(join(SRC, 'core/x.ts'), "import { S } from '../panel/state';"), [
    'core/x.ts: ../panel/state',
  ]);
  assert.deepEqual(forbiddenImports(join(SRC, 'core/x.ts'), "import { readFile } from 'node:fs';"), [
    'core/x.ts: node:fs',
  ]);
  assert.deepEqual(forbiddenImports(join(SRC, 'core/x.ts'), "import { type A } from '../protocol/protocol';"), [
    'core/x.ts: ../protocol/protocol',
  ]);
  assert.deepEqual(forbiddenImports(join(SRC, 'core/x.ts'), "import type { A } from '../protocol/protocol';"), []);
  assert.deepEqual(forbiddenImports(join(SRC, 'worker/x.ts'), "import { h } from '../panel/dom';"), [
    'worker/x.ts: ../panel/dom',
  ]);
  assert.deepEqual(forbiddenImports(join(SRC, 'docs/x.ts'), "import { h } from '../panel/dom';"), [
    'docs/x.ts: ../panel/dom',
  ]);
});
