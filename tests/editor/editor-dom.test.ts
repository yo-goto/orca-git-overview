import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll, test } from 'vitest';

const win = new Window();
const g = globalThis as Record<string, unknown>;
for (const k of Object.getOwnPropertyNames(win)) {
  if (k in g) continue;
  try {
    g[k] = (win as unknown as Record<string, unknown>)[k];
  } catch {
    // read-only on globalThis
  }
}
g.window = win;
g.document = win.document;

const payload = (file: string, line: string): string =>
  JSON.stringify({
    title: 'unstaged',
    file,
    repoPath: '/repo',
    diff: `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-old\n+${line}`,
  });

const requests: { name: string; input: unknown }[] = [];
let outcome: unknown = { opened: true };
let replace: (text: string) => void = () => undefined;
g.orca = {
  plugin: {
    request: async (name: string, input: unknown) => {
      requests.push({ name, input });
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
  },
  document: {
    session: async () => ({
      value: payload('first.ts', 'one'),
      readOnly: true,
      onReplace: (cb: (text: string) => void) => {
        replace = cb;
      },
    }),
  },
};

await import('../../src/editor/main');
afterAll(() => win.happyDOM.close());

const head = (): string => document.body.querySelector('b')?.textContent ?? '';
const text = (): string => document.body.textContent ?? '';

test('editor: shows the file of the .gitdiff document', () => {
  assert.equal(head(), 'first.ts');
});

test('editor: redraws when the worker rewrites the file', () => {
  replace(payload('second.ts', 'two'));
  assert.equal(head(), 'second.ts');
  assert.doesNotMatch(text(), /first\.ts/);
});

test('editor: says so when the file is not a diff', () => {
  replace('not json');
  assert.equal(head(), '');
  assert.match(text(), /Invalid file/);
});

const settle = () => new Promise((r) => setTimeout(r, 20));
const open = () => document.body.querySelector<HTMLButtonElement>('button.open');
const status = () => document.body.querySelector('[role=status]')?.textContent;

test('editor: the open button asks the worker to open the file of the diff', async () => {
  replace(payload('src/a.ts', 'one'));
  open()?.click();
  await settle();
  assert.deepEqual(requests, [{ name: 'file.open', input: { repoPath: '/repo', file: 'src/a.ts' } }]);
  assert.equal(status(), '');
});

test('editor: says why the file could not be opened', async () => {
  outcome = { opened: false, reason: 'no-workspace' };
  open()?.click();
  await settle();
  assert.match(status() ?? '', /workspace/i);
  outcome = new Error('boom');
  open()?.click();
  await settle();
  assert.equal(status(), 'boom');
});
