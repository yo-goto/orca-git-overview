// core/ の純粋さのガード（eslint.config.mjs と core/tsconfig.json）が効いていることを確かめる
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');
// projectService は実在するファイルしか扱えないので、中身だけを差し替える
const PROBE = join(SRC, 'core/result.ts');

// The lists are written out here on purpose: deriving them from the config would hide a removal.
const BANNED_GLOBALS = [
  'document',
  'window',
  'navigator',
  'location',
  'localStorage',
  'sessionStorage',
  'fetch',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'queueMicrotask',
  'performance',
  'process',
  'orca',
  'HTMLElement',
  'Node',
  'globalThis',
  'Promise',
];

const LINT_CASES: readonly (readonly [rule: string, source: string])[] = [
  ['functional/no-let', 'export let a = 1;'],
  ['functional/immutable-data', 'const a = [1];\na[0] = 2;\nexport const b = a;'],
  ['functional/prefer-immutable-types', 'export const f = (a: number[]): number => a.length;'],
  ['functional/no-classes', 'export class A {}'],
  ['functional/no-loop-statements', 'export const f = (): void => { for (;;) {} };'],
  ['functional/no-throw-statements', "export const f = (): never => { throw new Error('x'); };"],
  ['no-restricted-properties', 'export const a = Date.now();'],
  ['no-restricted-properties', 'export const a = Math.random();'],
  ['no-restricted-syntax', 'export const a = new Date();'],
  ['no-restricted-syntax', 'export const a = Date();'],
  ['no-restricted-syntax', 'export const f = async (): Promise<number> => 1;'],
  ['no-restricted-syntax', 'export async function f() {}'],
  ['no-restricted-syntax', 'export type A = Promise<number>;'],
  ['no-restricted-syntax', 'export type A = PromiseLike<number>;'],
  ['no-restricted-syntax', 'export const a = await 1;'],
];

// Orca's test register rejects the config's npm imports, so ESLint runs in a plain Node process.
const LINT_SCRIPT = `
import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
const eslint = new ESLint();
const results = [];
for (const source of JSON.parse(readFileSync(0, 'utf8'))) {
  const [result] = await eslint.lintText(source, { filePath: ${JSON.stringify(PROBE)} });
  results.push(result.messages.map((m) => m.ruleId));
}
process.stdout.write(JSON.stringify(results));
`;

const CLEAN = 'export const double = (x: number): number => x * 2;';
const globalSource = (name: string): string => `export const a = ${name};`;
const SOURCES = [CLEAN, ...LINT_CASES.map(([, source]) => source), ...BANNED_GLOBALS.map(globalSource)];

const reported = JSON.parse(
  execFileSync(process.execPath, ['--input-type=module', '-e', LINT_SCRIPT], {
    cwd: ROOT,
    input: JSON.stringify(SOURCES),
    encoding: 'utf8',
  }),
) as (string | null)[][];

const reportedRules = (source: string): (string | null)[] => {
  const rules = reported[SOURCES.indexOf(source)];
  assert.ok(rules);
  return rules;
};

test('eslint accepts pure code in core/', () => {
  assert.deepEqual(reportedRules(CLEAN), []);
});

for (const [rule, source] of LINT_CASES) {
  test(`eslint reports ${rule} for: ${source.replaceAll('\n', ' ')}`, () => {
    const rules = reportedRules(source);
    assert.ok(rules.includes(rule), `reported: ${rules.join(', ')}`);
  });
}

for (const name of BANNED_GLOBALS) {
  test(`eslint bans the ${name} global`, () => {
    const rules = reportedRules(globalSource(name));
    assert.ok(rules.includes('no-restricted-globals'), `reported: ${rules.join(', ')}`);
  });
}

// Type checks the real core program with one file's contents replaced by `source`.
const typeErrors = (source: string): string[] => {
  const config = ts.getParsedCommandLineOfConfigFile(join(SRC, 'core/tsconfig.json'), undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => assert.fail(ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  });
  assert.ok(config);
  const host = ts.createCompilerHost(config.options);
  const readFile = host.readFile.bind(host);
  host.readFile = (file) => (file === PROBE ? source : readFile(file));
  const program = ts.createProgram(config.fileNames, config.options, host);
  const probe = program.getSourceFile(PROBE);
  assert.ok(probe);
  return ts.getPreEmitDiagnostics(program, probe).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
};

test('core/ type checks the standard library and the text codecs', () => {
  const source = 'export const a = [new TextDecoder().decode(new TextEncoder().encode(String(Math.max(1, 2))))];\n';
  assert.deepEqual(typeErrors(source), []);
});

const HIDDEN_NAMES = [
  'document',
  'window',
  'console',
  'crypto',
  'XMLHttpRequest',
  'structuredClone',
  'fetch',
  'setTimeout',
  'process',
  'Buffer',
  'URL',
  'orca',
];

test('core/ cannot see DOM, Node or Orca names', () => {
  const source = HIDDEN_NAMES.map((name, i) => `export const a${i} = ${name};`).join('\n');
  const errors = typeErrors(source);
  assert.deepEqual(
    HIDDEN_NAMES.filter((name) => !errors.some((e) => e.startsWith(`Cannot find name '${name}'`))),
    [],
  );
});
