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

const candidate = (repoName: string) => ({
  repoPath: `/${repoName}`,
  repoName,
  file: 'src/a.ts',
  changeGroup: 'unstaged',
});

let found: readonly ReturnType<typeof candidate>[] | Error = [candidate('one')];
const requests: { name: string; input: unknown }[] = [];
let replace: (text: string) => void = () => undefined;
g.orca = {
  plugin: {
    request: async (name: string, input: { path: string }) => {
      requests.push({ name, input });
      if (found instanceof Error) throw found;
      if (name === 'file.diff.find') return { candidates: found, layout: 'unified', splitMinWidth: 800 };
      return { diff: `@@ -1 +1 @@\n-old\n+from ${input.path}`, truncated: false };
    },
  },
  document: {
    session: async () => ({
      value: 'text',
      onReplace: (cb: (text: string) => void) => {
        replace = cb;
      },
    }),
  },
};

const settle = () => new Promise((r) => setTimeout(r, 20));
const text = (): string => document.body.textContent ?? '';
const head = (): string => document.body.querySelector('header b')?.textContent ?? '';

await import('../../src/editor/file-diff');
await settle();
afterAll(() => win.happyDOM.close());

test('file diff view: shows the diff of the one matching file', () => {
  assert.equal(head(), 'src/a.ts');
  assert.match(text(), /one · unstaged/);
  assert.deepEqual(requests.at(-1), {
    name: 'file.diff',
    input: { path: '/one', file: 'src/a.ts', changeGroup: 'unstaged' },
  });
});

test('file diff view: says so when no changed file matches', async () => {
  found = [];
  replace('other');
  await settle();
  assert.equal(head(), '');
  assert.match(text(), /No changed file/);
});

test('file diff view: offers every match and shows the picked one', async () => {
  found = [candidate('one'), candidate('two')];
  replace('same');
  await settle();
  const buttons = [...document.body.querySelectorAll<HTMLButtonElement>('.pick button')];
  assert.deepEqual(
    buttons.map((b) => b.textContent),
    ['one · src/a.ts', 'two · src/a.ts'],
  );
  buttons[1]?.click();
  await settle();
  assert.match(text(), /two · unstaged/);
  assert.deepEqual(requests.at(-1)?.input, { path: '/two', file: 'src/a.ts', changeGroup: 'unstaged' });
});

test('file diff view: shows why the lookup failed', async () => {
  found = new Error('boom');
  replace('again');
  await settle();
  assert.match(text(), /boom/);
});
