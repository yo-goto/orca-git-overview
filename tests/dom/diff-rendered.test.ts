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
g.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { renderWithPierre } = await import('../../src/dom/pierre');

/** A full-context diff, one entry per line, each starting with ' ', '-' or '+'. */
const diffOf = (lines: readonly string[]): string => ['@@ -1 +1 @@', ...lines].join('\n');

type Shown = {
  readonly file?: string;
  readonly truncated?: boolean;
};

const root = document.createElement('div');
document.body.append(root);

const show = (lines: readonly string[], { file = 'doc.md', truncated = false }: Shown = {}): void =>
  renderWithPierre(root, { title: 'unstaged', file, diff: diffOf(lines), truncated, layout: 'split' });

const button = (name: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === name);
const rendered = (lines: readonly string[], options: Shown = {}): void => {
  show(lines, options);
  // The choice stays for the next document of the tab.
  button('Rendered')?.click();
};
const sides = (side: 'before' | 'after') => [...root.querySelectorAll(`.md-block.${side}`)];
const texts = (els: readonly Element[]) => els.map((e) => e.textContent?.trim());

test('rendered diff: offers the toggle for markdown only and starts in text', () => {
  show([' a', '-b', '+c'], { file: 'a.ts' });
  assert.equal(button('Rendered') === undefined, true);
  show([' a', '-b', '+c']);
  assert.equal(button('Text')?.getAttribute('aria-pressed'), 'true');
  assert.equal(button('Rendered')?.getAttribute('aria-pressed'), 'false');
  assert.equal(root.querySelector('.md-doc') === null, true);
});

test('rendered diff: pairs and marks changed blocks', () => {
  rendered([' # Title', ' ', '-old text', '+new text', ' ', '+- item']);
  const rows = [...root.querySelectorAll('.md-row')].map((r) => [
    r.getAttribute('data-change'),
    r.querySelector('.before')?.textContent?.trim(),
    r.querySelector('.after')?.textContent?.trim(),
  ]);
  assert.deepEqual(rows, [
    ['same', 'Title', 'Title'],
    ['changed', 'old text', 'new text'],
    ['added', '', 'item'],
  ]);
  assert.equal(sides('after')[0]?.querySelector('h1') === null, false);
});

test('rendered diff: folds unchanged blocks and expands them all', () => {
  const same = ['p1', 'p2', 'p3', 'p4'].flatMap((p) => [` ${p}`, ' ']);
  rendered([' # H', ' ', ...same, '-old', '+new']);
  assert.deepEqual(texts(sides('after')), ['H', 'p4', 'new']);
  assert.match(root.textContent ?? '', /3 unchanged blocks/);
  button('Show all')?.click();
  assert.deepEqual(texts(sides('after')), ['H', 'p1', 'p2', 'p3', 'p4', 'new']);
});

test('rendered diff: shows one side for added and deleted files', () => {
  rendered(['+# New']);
  assert.deepEqual([sides('before').length, sides('after').length], [0, 1]);
  rendered(['-# Gone']);
  assert.deepEqual([sides('before').length, sides('after').length], [1, 0]);
});

test('rendered diff: never inserts raw HTML from the document', () => {
  rendered([
    '+<script>globalThis.pwned = 1</script>',
    '+',
    '+text <img src="x" onerror="alert(1)"> <b>bold</b>',
    '+',
    '+[link](javascript:alert(1)) [site](https://example.com)',
    '+',
    '+```mermaid',
    '+flowchart LR',
    '+  A["<script>x</script>"] --> B',
    '+  click A "https://example.com"',
    '+```',
  ]);
  const doc = root.querySelector('.md-doc');
  assert.equal(doc?.querySelector('script, img, b, a[href], [onerror], foreignObject') === null, true);
  assert.equal(doc?.querySelector('svg') === null, false);
});

test('rendered diff: shows alt text instead of loading images', () => {
  rendered(['+![the chart](https://example.com/c.png)']);
  assert.equal(root.querySelector('img') === null, true);
  assert.deepEqual(texts(sides('after')), ['the chart']);
});

test('rendered diff: falls back to the source when a diagram fails', () => {
  rendered(['+```mermaid', '+flowchart LR', '+  -->', '+```']);
  assert.equal(root.querySelector('svg') === null, true);
  assert.match(sides('after')[0]?.querySelector('pre')?.textContent ?? '', /-->/);
});

test('rendered diff: explains why a truncated diff cannot be rendered', () => {
  show([' a', '-b', '+c'], { truncated: true });
  assert.equal(button('Rendered')?.disabled, true);
  assert.equal(root.querySelector('.md-doc') === null, true);
  assert.match(root.textContent ?? '', /whole file/);
});

test('rendered diff: shows frontmatter as code', () => {
  rendered(['+---', '+a: 1', '+---', '+', '+body']);
  assert.match(sides('after')[0]?.querySelector('pre')?.textContent ?? '', /a: 1/);
});

test('rendered diff: draws a diagram nested in a list', () => {
  rendered(['+- item', '+', '+  ```mermaid', '+  flowchart LR', '+    A --> B', '+  ```']);
  assert.equal(root.querySelector('li svg') === null, false);
});

test('rendered diff: draws an HTML table without its scripts or attributes', () => {
  rendered([
    '+<div onclick="alert(1)">',
    '+<table style="color:red" onmouseover="alert(1)">',
    '+  <tr><th colspan="2">head</th></tr>',
    '+  <tr><td><a href="javascript:alert(1)">one</a><br>two<script>bad()</script></td><td><img src="x" alt="logo"></td></tr>',
    '+</table>',
    '+</div>',
  ]);
  const table = root.querySelector('.md-block table');
  assert.equal(table?.querySelector('th')?.getAttribute('colspan'), '2');
  assert.equal(table?.querySelector('br') === null, false);
  assert.equal(root.querySelector('.md-doc :is(script, img, a, [style], [onclick], [onmouseover])') === null, true);
  assert.deepEqual(texts([...(table?.querySelectorAll('td') ?? [])]), ['onetwo', 'logo']);
  assert.doesNotMatch(table?.textContent ?? '', /bad/);
});

test('rendered diff: shows the alt text of an HTML image', () => {
  rendered(['+<img src="https://example.com/a.png" alt="alone">', '+', '+in <img src="b.png" alt="line"> text']);
  assert.equal(root.querySelector('img') === null, true);
  assert.deepEqual(texts(sides('after')), ['alone', 'in line text']);
});
