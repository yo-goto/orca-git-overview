import assert from 'node:assert/strict';
import { join } from 'node:path';
import stylelint from 'stylelint';
import { test } from 'vitest';

import type { ReadableRepo } from '../../src/protocol/protocol';

import { summaryChips, repoCounts } from '../../src/core/panel/present';
import { statusOfLetter } from '../../src/core/status';

import { STYLE } from '../../src/panel/style';

const CONFIG = join(import.meta.dirname, '..', '..', '.stylelintrc.json');

const rulesReportedFor = async (code: string): Promise<string[]> => {
  const { results } = await stylelint.lint({ code, configFile: CONFIG });
  return results.flatMap((r) => r.warnings.map((w) => w.rule));
};

test('STYLE passes stylelint', async () => {
  assert.deepEqual(await rulesReportedFor(STYLE), []);
});

test('colors are allowed only as the value of a custom property', async () => {
  assert.deepEqual(await rulesReportedFor(':root {\n  --red: #f00;\n  --bg: rgb(1 2 3 / 20%);\n}\n'), []);
  const direct = [
    '.a {\n  color: #f00;\n}\n',
    '.a {\n  background: rgb(1 2 3 / 20%);\n}\n',
    '.a {\n  color: red;\n}\n',
  ];
  for (const code of direct) assert.notDeepEqual(await rulesReportedFor(code), [], code);
});

test('palette colors are used through the semantic tokens, but may be defined in a custom property', async () => {
  assert.deepEqual(await rulesReportedFor(':root {\n  --c-ok: var(--green);\n}\n'), []);
  assert.deepEqual(await rulesReportedFor('.a {\n  background: var(--c-ok);\n}\n'), []);
  assert.notDeepEqual(await rulesReportedFor('.a {\n  background: var(--green);\n}\n'), []);
  assert.notDeepEqual(await rulesReportedFor('.a {\n  border: 1px solid var(--red);\n}\n'), []);
});

test('corner radii and font sizes come from the tokens', async () => {
  assert.deepEqual(
    await rulesReportedFor('.a {\n  border-radius: var(--radius-pill);\n  font-size: var(--text-sm);\n}\n'),
    [],
  );
  assert.deepEqual(await rulesReportedFor('.a {\n  border-radius: 50%;\n}\n'), []);
  assert.notDeepEqual(await rulesReportedFor('.a {\n  border-radius: 5px;\n}\n'), []);
  assert.notDeepEqual(await rulesReportedFor('.a {\n  font-size: 14px;\n}\n'), []);
});

test('classes are kebab-case, without exceptions for git status codes', async () => {
  assert.deepEqual(await rulesReportedFor('.st-warn {\n  color: inherit;\n}\n'), []);
  assert.deepEqual(await rulesReportedFor('.st-M {\n  color: inherit;\n}\n'), ['selector-class-pattern']);
  assert.deepEqual(await rulesReportedFor('.fooBar {\n  color: inherit;\n}\n'), ['selector-class-pattern']);
});

test('every status the panel can show has a color for the place that shows it', () => {
  const everything = { total: 2, dirty: 1, behind: 1, ahead: 1, conflicts: 1, errors: 1, branches: 2 };
  const nothing = { total: 2, dirty: 0, behind: 0, ahead: 0, conflicts: 0, errors: 0, branches: 1 };
  const repo = { conflicts: 1, staged: 1, unstaged: 1, untracked: 1 } as ReadableRepo;
  const classes = [
    ...[...summaryChips(everything), ...summaryChips(nothing)].map((c) => c.status && `.chip.c-${c.status}`),
    ...repoCounts(repo).map((c) => c.status && `.p-${c.status}`),
    ...['M', 'A', '?', 'D', 'R', 'C', 'U', 'T'].map((code) => `.st-${statusOfLetter(code)}`),
    // The values of RepoState other than 'err', which has its own .d-err.
    ...['danger', 'warn', 'info', 'ok'].map((state) => `.d-${state}`),
  ].filter((c) => c !== undefined);
  assert.deepEqual(
    classes.filter((c) => !new RegExp(`\\${c}(?![\\w-])`).test(STYLE)),
    [],
  );
});
