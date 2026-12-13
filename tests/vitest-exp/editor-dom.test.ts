import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { afterAll as after, test } from 'vitest';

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
  JSON.stringify({ title: 'unstaged', file, diff: `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-old\n+${line}` });

let replace: (text: string) => void = () => undefined;
g.orca = {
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

await import('../../editor/diff');
after(() => win.happyDOM.close());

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
