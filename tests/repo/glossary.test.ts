// New names must not use the aliases that GLOSSARY.md lists under `_Avoid_`.
// Only declared identifiers and CSS class names are read, never comments or text.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');
const LAYERS = ['core', 'protocol', 'worker', 'panel', 'editor', 'dom'];

// Each of these is also how the glossary's own concept is called, so a name alone cannot tell them apart.
const UNCHECKED = [
  'hidden', // a Hidden repo, which a Skipped repo must not be called
  'skipped', // a Skipped repo, which a Hidden repo must not be called
  'chip', // a Summary chip, which a Count pill must not be called
  'pill', // a Count pill, which a Summary chip must not be called
];

// Names that use an alias in another sense. Add one only when it does not mean the glossary's concept.
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  // grouping in general, and the repos that share a branch
  group: ['groupBy', 'groups', 'groupKey', 'BranchGroup', 'branchGroups'],
  // the elements of any collection
  item: ['item', 'items', 'withItem'],
  // a file or folder on disk, a record of git config or of the worktree list
  entry: [
    'entry',
    'entries',
    'Entry',
    'entryKind',
    'FileEntry',
    'ConfigEntry',
    'WorktreeEntry',
    'NewEntry',
    'newEntryPath',
    'entryMenu',
    'addEntryBtn',
  ],
  // the contents of a commit, the <details> element, the reason a repo was skipped
  detail: ['detail', 'details', 'CommitDetail', 'viewCommitDetail'],
  // why the root cannot be scanned
  blocked: ['blocked'],
  // the exit code of a process
  code: ['code'],
};

const words = (name: string): string[] =>
  name
    .split(/[._$-]+|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());

const forms = (word: string): string[] => [word, `${word}s`, `${word}es`, word.replace(/y$/, 'ies')];

/** Positions in `ws` where `phrase` starts; its last word may be plural. */
const found = (ws: readonly string[], phrase: readonly string[]): number[] =>
  ws.flatMap((_, at) =>
    phrase.every((w, i) => (i === phrase.length - 1 ? forms(w).includes(ws[at + i] ?? '') : ws[at + i] === w))
      ? [at]
      : [],
  );

type Glossary = { readonly terms: readonly string[][]; readonly aliases: readonly string[] };

const parseGlossary = (text: string): Glossary => ({
  terms: [...text.matchAll(/^\*\*(.+)\*\*:$/gm)].map((m) => words(m[1]!.replaceAll(' ', '-'))),
  aliases: [...new Set([...text.matchAll(/^_Avoid_: (.+)$/gm)].flatMap((m) => m[1]!.split(', ')))],
});

/** The aliases a name uses, once the glossary's own terms in it are set aside. */
const aliasesIn = (name: string, { terms, aliases }: Glossary): string[] => {
  const ws = words(name);
  const inTerm = new Set(terms.flatMap((term) => found(ws, term).flatMap((at) => term.map((_, i) => at + i))));
  const rest = ws.map((w, i) => (inTerm.has(i) ? '' : w));
  return aliases.filter((alias) => !UNCHECKED.includes(alias) && found(rest, alias.split(' ')).length > 0);
};

const isDeclaration = (node: ts.Node): node is ts.NamedDeclaration =>
  ts.isVariableDeclaration(node) ||
  ts.isFunctionDeclaration(node) ||
  ts.isParameter(node) ||
  ts.isBindingElement(node) ||
  ts.isTypeAliasDeclaration(node) ||
  ts.isTypeParameterDeclaration(node) ||
  ts.isPropertySignature(node);

/** Declared identifiers, and the classes (as `.name`) of the stylesheets held in `*STYLE` and `*CSS` constants. */
const namesIn = (file: string, text: string): string[] => {
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (isDeclaration(node) && node.name && ts.isIdentifier(node.name)) names.push(node.name.text);
    if (ts.isVariableDeclaration(node) && /(STYLE|CSS)$/.test(node.name.getText())) {
      const css = node.initializer?.getText().replace(/\/\*[\s\S]*?\*\//g, '') ?? '';
      names.push(...[...css.matchAll(/\.[a-zA-Z][\w-]*/g)].map((m) => m[0]));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return [...new Set(names)];
};

const glossary = parseGlossary(readFileSync(join(ROOT, 'GLOSSARY.md'), 'utf8'));

const declared = LAYERS.flatMap((layer) =>
  readdirSync(join(SRC, layer), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) => {
      const file = `${layer}/${f}`;
      return namesIn(file, readFileSync(join(SRC, file), 'utf8')).map((name) => ({ file, name }));
    }),
);

const violations = (names: typeof declared): string[] =>
  names.flatMap(({ file, name }) =>
    aliasesIn(name, glossary)
      .filter((alias) => ALLOWED[alias]?.includes(name) !== true)
      .map((alias) => `${file}: ${name} (avoid "${alias}")`),
  );

const violationsIn = (source: string): string[] =>
  violations(namesIn('panel/x.ts', source).map((name) => ({ file: 'panel/x.ts', name })));

test('no identifier or class name uses an alias the glossary avoids', () => {
  assert.deepEqual(violations(declared), []);
});

test('the glossary is read', () => {
  assert.ok(glossary.terms.length > 20);
  assert.ok(glossary.aliases.includes('note') && glossary.aliases.includes('group folder'));
});

test('every allowed and unchecked entry is still needed', () => {
  const stale = Object.entries(ALLOWED).flatMap(([alias, names]) =>
    names.filter((n) => !declared.some((d) => d.name === n && aliasesIn(n, glossary).includes(alias))),
  );
  assert.deepEqual(stale, []);
  assert.deepEqual(
    UNCHECKED.filter((alias) => !glossary.aliases.includes(alias)),
    [],
  );
});

test('the check rejects an alias in each kind of name', () => {
  const rejected = (source: string, name: string): void => {
    assert.match(violationsIn(source).join('\n'), new RegExp(`: ${name.replace('.', '\\.')} \\(`), source);
  };
  rejected('const groupName = 1;', 'groupName');
  rejected('type FileGroup = string;', 'FileGroup');
  rejected('type A = { readonly note: string };', 'note');
  rejected('const f = (repoBadges: string) => repoBadges;', 'repoBadges');
  rejected('function screenEntries() {}', 'screenEntries');
  rejected('const NOTE_MS = 1;', 'NOTE_MS');
  rejected('export const STYLE = `.item:hover { color:red }`;', '.item');
  rejected('export const DIFF_CSS = `.hdr .ref-chip { color:red }`;', '.ref-chip');
});

test('the check leaves glossary terms, comments and text alone', () => {
  const source = [
    '// a note about the group',
    "const label = 'note: group';",
    'const changeGroups = 1;',
    'const statusLetter = 2;',
    'export const STYLE = `.menu-item { color:red } /* .note */`;',
  ].join('\n');
  assert.deepEqual(violationsIn(source), []);
});
