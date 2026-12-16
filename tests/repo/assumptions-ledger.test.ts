// docs/repo-deck/dev/assumptions.md (in the workspace's notes repo) lists what the plugin assumes about Orca, git and the browser.
// Every entry must say how to check it, and the files and tests it names must exist.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

import { HAS_PROJECT_NOTES } from './rationale';

const ROOT = join(import.meta.dirname, '..', '..');
const LEDGER = join(ROOT, '..', '..', '..', 'docs', 'repo-deck', 'dev', 'assumptions.md');

const STATES = ['有効', '要確認', '崩れた'];

type Entry = { readonly title: string; readonly body: string };
type Files = { readonly exists: (path: string) => boolean; readonly read: (path: string) => string };

const entriesOf = (markdown: string): readonly Entry[] =>
  markdown
    .split(/^### /m)
    .slice(1)
    .map((section) => {
      const [title = '', ...rest] = section.split('\n');
      return { title, body: rest.join('\n').split(/^## /m)[0] ?? '' };
    });

const fieldOf = (body: string, name: string): string | undefined =>
  new RegExp(`^- ${name}: (.*)$`, 'm').exec(body)?.[1];

const filled = (value: string | undefined): boolean => value !== undefined && value.trim() !== '';

// `tests/x.test.ts` `name`: the file exists and holds the name. Other `src/` and `tests/` paths must exist.
const referenceProblems = ({ title, body }: Entry, files: Files): readonly string[] =>
  [...body.matchAll(/`((?:src|tests|tools)\/[^`\s]+\.[a-z]+)`(?: `([^`]+)`)?/g)].flatMap(([, path = '', name]) => {
    if (!files.exists(path)) return [`${title}: no such file: ${path}`];
    if (name !== undefined && path.startsWith('tests/') && !files.read(path).includes(name))
      return [`${title}: no test named "${name}" in ${path}`];
    return [];
  });

const entryProblems = (entry: Entry, files: Files): readonly string[] => {
  const state = fieldOf(entry.body, '状態');
  return [
    ...(state === undefined || !STATES.some((s) => state.replaceAll('*', '').startsWith(s))
      ? [`${entry.title}: 状態 is missing or not one of ${STATES.join(', ')}`]
      : []),
    ...(filled(fieldOf(entry.body, '確かめ方')) ? [] : [`${entry.title}: 確かめ方 is missing`]),
    ...(filled(fieldOf(entry.body, '内容')) ? [] : [`${entry.title}: 内容 is missing`]),
    ...referenceProblems(entry, files),
  ];
};

const ledgerProblems = (markdown: string, files: Files): readonly string[] => {
  const entries = entriesOf(markdown);
  const titles = entries.map((e) => e.title);
  return [
    ...(entries.length === 0 ? ['no entries'] : []),
    ...titles.filter((t, i) => titles.indexOf(t) !== i).map((t) => `duplicate entry: ${t}`),
    ...entries.flatMap((e) => entryProblems(e, files)),
  ];
};

const FILES: Files = {
  exists: (path) => existsSync(join(ROOT, path)),
  read: (path) => readFileSync(join(ROOT, path), 'utf8'),
};

const ENTRY = (extra = ''): string => `## Orca\n\n### a\n\n- 状態: 有効\n- 内容: x\n- 確かめ方: 手動で見る\n${extra}\n`;
const NONE: Files = { exists: () => false, read: () => '' };
const SOME: Files = { exists: () => true, read: () => "test('name', () => {})" };

test('assumptions: a complete entry has no problems', () => {
  assert.deepEqual(ledgerProblems(ENTRY(), NONE), []);
  assert.deepEqual(ledgerProblems(ENTRY('- 場所: `src/a.ts`'), SOME), []);
});

test('assumptions: an entry without a way to check is reported', () => {
  const md = ENTRY().replace('- 確かめ方: 手動で見る\n', '');
  assert.deepEqual(ledgerProblems(md, NONE), ['a: 確かめ方 is missing']);
  assert.deepEqual(ledgerProblems(ENTRY().replace('手動で見る', ''), NONE), ['a: 確かめ方 is missing']);
});

test('assumptions: an entry without a known state is reported', () => {
  assert.equal(ledgerProblems(ENTRY().replace('有効', '不明'), NONE).length, 1);
  assert.equal(ledgerProblems(ENTRY().replace('- 状態: 有効\n', ''), NONE).length, 1);
  assert.deepEqual(ledgerProblems(ENTRY().replace('有効', '**要確認**'), NONE), []);
  assert.deepEqual(ledgerProblems(ENTRY().replace('有効', '**崩れた（解消済み）**'), NONE), []);
});

test('assumptions: a missing file or test name is reported', () => {
  assert.deepEqual(ledgerProblems(ENTRY('- 場所: `src/a.ts`'), NONE), ['a: no such file: src/a.ts']);
  assert.deepEqual(ledgerProblems(ENTRY('- テスト: `tests/a.test.ts` `other`'), SOME), [
    'a: no test named "other" in tests/a.test.ts',
  ]);
  assert.deepEqual(ledgerProblems(ENTRY('- テスト: `tests/a.test.ts` `name`'), SOME), []);
});

test('assumptions: a duplicate entry and an empty ledger are reported', () => {
  assert.deepEqual(ledgerProblems(ENTRY() + ENTRY(), NONE), ['duplicate entry: a']);
  assert.deepEqual(ledgerProblems('# 台帳\n', NONE), ['no entries']);
});

test('assumptions: the next section does not belong to the last entry', () => {
  const md = ENTRY() + '## 見直しのしかた\n\n- `src/gone.ts`\n';
  assert.deepEqual(ledgerProblems(md, NONE), []);
});

// The notes repo is not part of the plugin's own repo: outside the workspace layout the real ledger is not there.
test.skipIf(!HAS_PROJECT_NOTES)(
  'assumptions: the ledger in docs/repo-deck/dev/assumptions.md agrees with the code',
  () => {
    assert.deepEqual(ledgerProblems(readFileSync(LEDGER, 'utf8'), FILES), []);
  },
);
