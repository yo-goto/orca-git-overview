import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import stylelint from 'stylelint';

import { STYLE } from '../panel/style';

const CONFIG = join(import.meta.dirname, '..', '.stylelintrc.json');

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

test('git status code classes are allowed, other camelCase classes are not', async () => {
  assert.deepEqual(await rulesReportedFor('.st-M {\n  color: inherit;\n}\n'), []);
  assert.deepEqual(await rulesReportedFor('.fooBar {\n  color: inherit;\n}\n'), ['selector-class-pattern']);
});
