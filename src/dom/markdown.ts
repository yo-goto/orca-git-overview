import { frontmatterLength, type Block } from '../core/diff/blocks';
import { t } from '../core/i18n/i18n';

// The blocks of a markdown document and the DOM of each one. The document is untrusted: of its HTML only
// tables and image alt texts are shown, nothing is loaded from it and nothing in it can be clicked.
import { MarkdownIt, renderDiagram } from '../../vendor/markdown.js';

export type MarkdownBlock = Block & {
  readonly draw: () => Node;
};

const md = MarkdownIt({ html: true });
const { rules } = md.renderer;

const escaped = md.utils.escapeHtml;
// Of the document's HTML only tables and images are shown: rebuilt from these tags, never passed through.
const TABLE_TAGS = new Set(['table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'br']);
const TABLE_ATTRIBUTES = ['colspan', 'rowspan', 'span'];
const DROPPED_WHOLE = new Set([
  'script',
  'style',
  'template',
  'iframe',
  'object',
  'svg',
  'math',
  'noscript',
  'textarea',
]);

const altText = (text: string): HTMLSpanElement => {
  const span = document.createElement('span');
  span.className = 'md-alt';
  span.textContent = text;
  return span;
};

const rebuilt = (node: Node): readonly Node[] => {
  if (node.nodeType === Node.TEXT_NODE) return [document.createTextNode(node.textContent ?? '')];
  if (!(node instanceof Element) || DROPPED_WHOLE.has(node.localName)) return [];
  if (node.localName === 'img') return [altText(node.getAttribute('alt') ?? node.getAttribute('src') ?? '')];
  const children = Array.from(node.childNodes).flatMap(rebuilt);
  if (!TABLE_TAGS.has(node.localName)) return children;
  const el = document.createElement(node.localName);
  for (const name of TABLE_ATTRIBUTES) {
    const value = node.getAttribute(name) ?? undefined;
    if (value !== undefined) el.setAttribute(name, value);
  }
  el.append(...children);
  return [el];
};

/** The tables and images of a piece of HTML, with the text around them. */
const shownHtml = (source: string): HTMLDivElement => {
  // A template is inert: nothing in it loads or runs while it is read.
  const template = document.createElement('template');
  template.innerHTML = source;
  const box = document.createElement('div');
  box.append(...Array.from(template.content.childNodes).flatMap(rebuilt));
  return box;
};

rules['html_block'] = (tokens, i) => {
  const box = shownHtml(tokens[i]?.content ?? '');
  return box.querySelector('table, .md-alt')
    ? box.outerHTML
    : `<p class="md-omitted">${escaped(t('diffHtmlOmitted'))}</p>`;
};
rules['html_inline'] = (tokens, i) => shownHtml(tokens[i]?.content ?? '').querySelector('.md-alt')?.outerHTML ?? '';
rules['image'] = (tokens, i) =>
  `<span class="md-alt">${escaped(md.renderer.renderInlineAsText(tokens[i]?.children ?? [], md.options, {}))}</span>`;
// A link without a target: following one would navigate the editor's frame away.
rules['link_open'] = () => '<a>';

const code = (source: string): HTMLPreElement => {
  const pre = document.createElement('pre');
  pre.textContent = source;
  return pre;
};

const LOCAL_URL = /url\(\s*(?!['"]?#)/i;

/** Pele escapes the diagram's text; this drops whatever could still run or load, should it fail to. */
const clean = (svg: string): DocumentFragment => {
  const template = document.createElement('template');
  template.innerHTML = svg;
  for (const el of template.content.querySelectorAll('*')) {
    if (/^(script|foreignobject|image|iframe)$/i.test(el.localName)) el.remove();
    for (const { name, value } of Array.from(el.attributes)) {
      const loads = /(^|:)href$/.test(name) ? !value.startsWith('#') : LOCAL_URL.test(value);
      if (name.startsWith('on') || loads) el.removeAttribute(name);
    }
  }
  return template.content;
};

// The markers of a diagram are referred to by id, so no two diagrams of the page may share a prefix.
let diagrams = 0;

const diagram = (source: string): Node => {
  try {
    const idPrefix = `md-diagram-${++diagrams}`;
    return clean(renderDiagram(source, { idPrefix, links: false, images: false }).svg);
  } catch {
    return code(source);
  }
};

/** The rendered markdown, its mermaid fences drawn (also the ones nested in a list or a quote). */
const html = (markup: string): DocumentFragment => {
  const template = document.createElement('template');
  template.innerHTML = markup;
  for (const fence of template.content.querySelectorAll('pre > code.language-mermaid'))
    fence.parentElement?.replaceWith(diagram(fence.textContent));
  return template.content;
};

export const markdownBlocks = (text: string): readonly MarkdownBlock[] => {
  const lines = text.split('\n');
  const skip = frontmatterLength(lines);
  const env = {};
  const tokens = md.parse(lines.slice(skip).join('\n'), env);
  const starts = tokens.flatMap((token, i) => (token.level === 0 && token.nesting !== -1 ? [i] : []));
  const blocks = starts.flatMap((start, j): readonly MarkdownBlock[] => {
    const own = tokens.slice(start, starts[j + 1]);
    const [first] = own;
    if (!first?.map) return [];
    const [from, to] = first.map;
    const source = lines
      .slice(skip + from, skip + to)
      .join('\n')
      .trimEnd();
    const draw = () => html(md.renderer.render(own, md.options, env));
    return [{ line: skip + from + 1, kind: first.type.replace(/_open$/, ''), source, draw }];
  });
  if (skip === 0) return blocks;
  const source = lines.slice(0, skip).join('\n');
  return [{ line: 1, kind: 'frontmatter', source, draw: () => code(source) }, ...blocks];
};
