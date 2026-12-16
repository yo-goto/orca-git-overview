import { Window } from 'happy-dom';
import assert from 'node:assert/strict';
import { test } from 'vitest';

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

const observers: { cb: () => void; targets: Set<Element> }[] = [];
g.ResizeObserver = class {
  targets = new Set<Element>();
  constructor(cb: () => void) {
    observers.push({ cb, targets: this.targets });
  }
  observe(el: Element) {
    this.targets.add(el);
  }
  unobserve(el: Element) {
    this.targets.delete(el);
  }
  disconnect() {
    this.targets.clear();
  }
};

const { parsePayload } = await import('../../src/core/diff/diff');
const { renderDiff } = await import('../../src/dom/diff');
const { renderWithPierre } = await import('../../src/dom/pierre');

const DIFF = ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,3 +1,3 @@', ' one', '-two', '+TWO', ' three'].join(
  '\n',
);

const mountRoot = (width: number): HTMLElement => {
  const root = document.createElement('div');
  let w = width;
  Object.defineProperty(root, 'clientWidth', {
    get: () => w,
    set: (v: number) => {
      w = v;
    },
  });
  document.body.append(root);
  return root;
};

const resize = (root: HTMLElement, width: number): void => {
  (root as unknown as { clientWidth: number }).clientWidth = width;
  for (const o of observers) if (o.targets.has(root)) o.cb();
};

const settle = () => new Promise((r) => setTimeout(r, 100));
const pressed = (root: HTMLElement) =>
  root.querySelector<HTMLButtonElement>('.dl button[aria-pressed=true]')?.dataset.mode;
const pierreMode = (root: HTMLElement) => {
  const type = root.querySelector('diffs-container')?.shadowRoot?.querySelector('pre')?.dataset.diffType;
  return type === 'single' ? 'unified' : type;
};
const click = (root: HTMLElement, mode: string) =>
  root.querySelector<HTMLButtonElement>(`.dl button[data-mode=${mode}]`)!.click();

test('renderDiff: split rows have both sides, unified rows one column', () => {
  const root = mountRoot(1000);
  renderDiff(root, { title: 't', file: 'x', diff: DIFF }, { mode: 'split' });
  assert.deepEqual(
    [...root.querySelectorAll('tbody tr')].map((tr) => tr.children.length),
    [4, 4, 4],
  );
  renderDiff(root, { title: 't', file: 'x', diff: DIFF }, { mode: 'unified' });
  assert.deepEqual(
    [...root.querySelectorAll('tbody tr')].map((tr) => tr.className),
    ['ctx', 'del', 'add', 'ctx'],
  );
});

test('renderDiff: layout buttons mark the current mode and report clicks', () => {
  const root = mountRoot(1000);
  const picked: string[] = [];
  renderDiff(root, { title: 't', file: 'x', diff: DIFF }, { mode: 'unified', onMode: (m) => picked.push(m) });
  assert.equal(pressed(root), 'unified');
  click(root, 'split');
  assert.deepEqual(picked, ['split']);
});

test('renderDiff: no layout buttons without a callback or for binary files', () => {
  const root = mountRoot(1000);
  renderDiff(root, { title: 't', file: 'x', diff: DIFF }, { mode: 'split' });
  assert.equal(root.querySelector('.dl'), null);
  renderDiff(
    root,
    { title: 't', file: 'x', diff: 'Binary files a/x and b/x differ' },
    { mode: 'split', onMode: () => undefined },
  );
  assert.equal(root.querySelector('.dl'), null);
});

const openBtn = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button.open');
const OPENABLE = { title: 't', file: 'x', diff: DIFF, repoPath: '/r' };

test('renderDiff: the open button calls back when the file can be opened', () => {
  const root = mountRoot(1000);
  let n = 0;
  renderDiff(root, OPENABLE, {
    onOpenFile: async () => {
      n++;
      return '';
    },
  });
  assert.equal(openBtn(root)?.disabled, false);
  openBtn(root)?.click();
  assert.equal(n, 1);
});

test('renderDiff: the open button is disabled for a deleted or missing file or an old payload', () => {
  const onOpenFile = async () => '';
  const deleted = ['deleted file mode 100644', '--- a/x', '+++ /dev/null', '@@ -1 +0,0 @@', '-one'].join('\n');
  for (const p of [
    { ...OPENABLE, diff: deleted },
    { ...OPENABLE, missing: true },
    { title: 't', file: 'x', diff: DIFF },
  ]) {
    const root = mountRoot(1000);
    renderDiff(root, p, { onOpenFile });
    assert.equal(openBtn(root)?.disabled, true);
  }
});

test('renderDiff: the open button also shows for binary files, and a failure is written next to it', async () => {
  const root = mountRoot(1000);
  renderDiff(
    root,
    { ...OPENABLE, diff: 'Binary files a/x and b/x differ' },
    { onOpenFile: async () => 'No workspace' },
  );
  openBtn(root)?.click();
  await settle();
  assert.equal(root.querySelector('[role=status]')?.textContent, 'No workspace');
});

test('renderDiff: no open button without a callback', () => {
  const root = mountRoot(1000);
  renderDiff(root, OPENABLE, { mode: 'split' });
  assert.equal(openBtn(root), null);
});

test('renderWithPierre: fixed layouts ignore the width', async () => {
  const root = mountRoot(300);
  renderWithPierre(root, { title: 't', file: 'x.ts', diff: DIFF, layout: 'split' });
  await settle();
  assert.equal(pierreMode(root), 'split');
  renderWithPierre(root, { title: 't', file: 'x.ts', diff: DIFF, layout: 'unified' });
  resize(root, 2000);
  await settle();
  assert.equal(pierreMode(root), 'unified');
  assert.equal(pressed(root), 'unified');
});

test('renderWithPierre: auto follows the width and the configured breakpoint', async () => {
  const root = mountRoot(1000);
  renderWithPierre(root, { title: 't', file: 'x.ts', diff: DIFF, layout: 'auto', splitMinWidth: 900 });
  await settle();
  assert.equal(pierreMode(root), 'split');
  resize(root, 850);
  await settle();
  assert.equal(pierreMode(root), 'unified');
  assert.equal(pressed(root), 'unified');
  resize(root, 950);
  await settle();
  assert.equal(pierreMode(root), 'split');
  assert.equal(pressed(root), 'split');
});

// Runs last: a button choice sticks for the rest of the editor's life.
test('renderWithPierre: a button choice overrides auto and survives resizes and reloads', async () => {
  const root = mountRoot(1000);
  const p = { title: 't', file: 'x.ts', diff: DIFF, layout: 'auto' as const };
  renderWithPierre(root, p);
  await settle();
  click(root, 'unified');
  await settle();
  assert.equal(pierreMode(root), 'unified');
  resize(root, 2000);
  await settle();
  assert.equal(pierreMode(root), 'unified');
  renderWithPierre(root, p);
  await settle();
  assert.equal(pierreMode(root), 'unified');
});

test('parsePayload: rejects text that is not a diff payload', () => {
  const payload = { title: 'staged', file: 'a.ts', diff: '' };
  assert.deepEqual(parsePayload(JSON.stringify(payload)), payload);
  for (const text of ['not json', 'null', '[]', '{"title":"x","file":"a.ts"}'])
    assert.equal(parsePayload(text), undefined);
});
