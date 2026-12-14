// Unchecked strings must not reach git(): this is a promise of the types, so it is tested with the compiler.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const PROBE = join(ROOT, 'tests/worker/git-types.probe.ts');

const HEADER = `
import { isHash, isRefName, isRelPath } from '../../src/core/git/args';
import { isRepoDir, isTrustedDir } from '../../src/core/git/safety';
import { git, readConfig } from '../../src/worker/git';
declare const text: string;
declare const isAbsolute: (p: string) => boolean;
`;

// Line numbers of the errors in `body`, checked as a file next to the tests.
const errorLines = (body: readonly string[]): number[] => {
  const source = `${HEADER}${body.join('\n')}\n`;
  const config = ts.getParsedCommandLineOfConfigFile(join(ROOT, 'tsconfig.json'), undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => assert.fail(ts.flattenDiagnosticMessageText(d.messageText, '\n')),
  });
  assert.ok(config);
  const host = ts.createCompilerHost(config.options);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  host.readFile = (file) => (file === PROBE ? source : readFile(file));
  host.fileExists = (file) => file === PROBE || fileExists(file);
  const program = ts.createProgram([PROBE], config.options, host);
  const probe = program.getSourceFile(PROBE);
  assert.ok(probe);
  const first = HEADER.split('\n').length - 1;
  return ts
    .getPreEmitDiagnostics(program, probe)
    .map((d) => probe.getLineAndCharacterOfPosition(d.start ?? 0).line - first);
};

const CHECKED = `export const ok = async (): Promise<void> => {
  if (!isTrustedDir(text, { real: text, gitDirs: [] }, { trusted: [] })) return;
  await readConfig(text);
  if (!isRepoDir(text, [])) return;
  if (isRelPath(text, isAbsolute)) await git(text, ['log', '--follow', '--', text]);
};
export const values = async (dir: string, hash: string, branch: string): Promise<void> => {
  if (!isTrustedDir(dir, { real: dir, gitDirs: [] }, { trusted: [] }) || !isRepoDir(dir, [])) return;
  if (isHash(hash)) await git(dir, ['show', hash, '--']);
  if (isRefName(branch)) await git(dir, ['switch', '--track', '--', \`refs/remotes/\${branch}\`]);
  await git(dir, ['commit', \`--message=\${text}\`]);
};`.split('\n');

test('checked values and fixed words reach git()', () => {
  assert.deepEqual(errorLines(CHECKED), []);
});

const UNCHECKED: readonly (readonly [name: string, call: string])[] = [
  ['folder', "void git(text, ['status']);"],
  [
    'path',
    "if (isTrustedDir(text, { real: text, gitDirs: [] }, { trusted: [] }) && isRepoDir(text, [])) void git(text, ['add', '--', String(1)]);",
  ],
  [
    'argument list',
    'export const f = (dir: string, args: string[]) => isTrustedDir(dir, { real: dir, gitDirs: [] }, { trusted: [] }) && isRepoDir(dir, []) && git(dir, args);',
  ],
  [
    'folder whose config was not read',
    "if (isTrustedDir(text, { real: text, gitDirs: [] }, { trusted: [] })) void git(text, ['status']);",
  ],
  ['folder outside the trust check', 'void readConfig(text);'],
];

for (const [name, call] of UNCHECKED) {
  test(`an unchecked ${name} is a type error`, () => {
    assert.deepEqual(errorLines([call]), [0]);
  });
}
