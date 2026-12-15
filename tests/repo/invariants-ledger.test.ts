// docs/invariants.md lists every property test by the name after `invariant: `, and the two must agree.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const TESTS = join(ROOT, 'tests');
const LEDGER = join(ROOT, 'docs', 'invariants.md');

type Row = { readonly id: string; readonly file: string };
type TestsByFile = ReadonlyMap<string, readonly string[]>;

const PREFIX = /^invariant: ([a-z0-9-]+): /;

const parseLedger = (markdown: string): readonly Row[] =>
  markdown.split('\n').flatMap((line) => {
    const m = /^\| ([a-z0-9-]+) \| (\S+\.test\.ts) \|$/.exec(line);
    return m ? [{ id: m[1]!, file: m[2]! }] : [];
  });

const idOf = (title: string) => PREFIX.exec(title)?.[1];

const duplicates = (items: readonly string[]) => items.filter((x, i) => items.indexOf(x) !== i);

// Every way the ledger and the test names can disagree, as lines to read.
const ledgerProblems = (rows: readonly Row[], tests: TestsByFile): readonly string[] => {
  const listed = (file: string) => new Set(rows.filter((r) => r.file === file).map((r) => r.id));
  return [
    ...duplicates(rows.map((r) => r.id)).map((id) => `duplicate row: ${id}`),
    ...rows
      .filter((r) => !(tests.get(r.file) ?? []).some((title) => idOf(title) === r.id))
      .map((r) => `no test named invariant: ${r.id} in ${r.file}`),
    ...[...tests].flatMap(([file, titles]) => [
      ...titles
        .filter((title) => idOf(title) === undefined)
        .map((title) => `${file}: the name does not start with "invariant: <id>: ": ${title}`),
      ...titles
        .flatMap((title) => idOf(title) ?? [])
        .filter((id) => !listed(file).has(id))
        .map((id) => `${file}: invariant ${id} is not in the ledger`),
      ...duplicates(titles.flatMap((title) => idOf(title) ?? [])).map((id) => `${file}: duplicate invariant ${id}`),
    ]),
  ];
};

const testFiles = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? testFiles(join(dir, e.name)) : e.name.endsWith('-properties.test.ts') ? [join(dir, e.name)] : [],
  );

// The first argument of each `test('...')` call, which is how Vitest names it.
const testTitles = (path: string): readonly string[] => {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const titles: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'test') {
      const [title] = node.arguments;
      if (title !== undefined && ts.isStringLiteralLike(title)) titles.push(title.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return titles;
};

const actualTests = (): TestsByFile =>
  new Map(testFiles(TESTS).map((f) => [relative(TESTS, f).split('\\').join('/'), testTitles(f)]));

test('ledger: every property test is listed, and every row names a test that exists', () => {
  assert.deepEqual(ledgerProblems(parseLedger(readFileSync(LEDGER, 'utf8')), actualTests()), []);
});

test('ledger: a renamed, removed, unnamed or unlisted test is reported', () => {
  const rows: readonly Row[] = [
    { id: 'a-b', file: 'core/x-properties.test.ts' },
    { id: 'c', file: 'core/x-properties.test.ts' },
  ];
  const tests = (titles: readonly string[]): TestsByFile => new Map([['core/x-properties.test.ts', titles]]);
  const ok = tests(['invariant: a-b: first', 'invariant: c: second']);
  assert.deepEqual(ledgerProblems(rows, ok), []);
  assert.deepEqual(ledgerProblems(rows, tests(['invariant: a-b: first', 'invariant: c2: second'])), [
    'no test named invariant: c in core/x-properties.test.ts',
    'core/x-properties.test.ts: invariant c2 is not in the ledger',
  ]);
  assert.deepEqual(ledgerProblems(rows, tests(['invariant: a-b: first'])), [
    'no test named invariant: c in core/x-properties.test.ts',
  ]);
  assert.deepEqual(ledgerProblems(rows, tests([...ok.get('core/x-properties.test.ts')!, 'plain name'])), [
    'core/x-properties.test.ts: the name does not start with "invariant: <id>: ": plain name',
  ]);
  assert.deepEqual(ledgerProblems([...rows, rows[0]!], ok), ['duplicate row: a-b']);
  assert.deepEqual(ledgerProblems(rows, tests([...ok.get('core/x-properties.test.ts')!, 'invariant: c: again'])), [
    'core/x-properties.test.ts: duplicate invariant c',
  ]);
});
