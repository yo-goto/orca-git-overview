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

test('git status code classes are allowed, other camelCase classes are not', async () => {
  assert.deepEqual(await rulesReportedFor('.st-M {\n  color: inherit;\n}\n'), []);
  assert.deepEqual(await rulesReportedFor('.fooBar {\n  color: inherit;\n}\n'), ['selector-class-pattern']);
});
