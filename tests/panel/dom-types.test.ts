// A misspelled or mistyped attribute of h() must not compile: this is a promise of the types, so it is tested with the compiler.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const PROBE = join(ROOT, 'tests/panel/dom-types.probe.ts');

const HEADER = `
import { h } from '../../src/panel/dom';
declare const text: string | undefined;
declare const flag: boolean;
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

const CHECKED = [
  "h('div', { class: 'a', title: text, 'data-scroll': 'x', 'aria-label': text, tabindex: 0 }, 'child');",
  "h('button', { disabled: flag, onclick: (e) => e.stopPropagation() });",
  "h('input', { type: 'checkbox', checked: flag, onkeydown: (e) => void e.key });",
  "h('details', { open: flag });",
  "h('img', { src: 'a.png', alt: '' });",
  "h('span');",
];

test('the attributes of each tag compile', () => {
  assert.deepEqual(errorLines(CHECKED), []);
});

const UNCHECKED: readonly (readonly [name: string, call: string])[] = [
  ['misspelled attribute', "h('div', { clas: 'a' });"],
  ['misspelled event', "h('button', { onClick: () => {} });"],
  ['handler that is not a function', "h('button', { onclick: 42 });"],
  ['handler of another event type', "h('button', { onclick: (e: KeyboardEvent) => void e.key });"],
  ['attribute of another tag', "h('div', { checked: true });"],
  ['value of the wrong type', "h('button', { disabled: 'yes' });"],
];

for (const [name, call] of UNCHECKED) {
  test(`a ${name} is a type error`, () => {
    assert.deepEqual(errorLines([call]), [0]);
  });
}
