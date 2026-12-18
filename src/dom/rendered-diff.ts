// The two versions of a markdown file rendered block by block, side by side or one above the other.
import { diffSides, foldRows, pairBlocks, type BlockRow } from '../core/diff/blocks';
import type { Row } from '../core/diff/diff';
import { t } from '../core/i18n/i18n';

import { markdownBlocks, type MarkdownBlock } from './markdown';

export const RENDERED_CSS = `
.md-doc { font:13px/1.6 system-ui, sans-serif; padding:8px 12px;
  --pele-bg:var(--orca-background); --pele-fg:var(--orca-foreground); --pele-line:var(--orca-foreground);
  --pele-muted:color-mix(in srgb, var(--orca-foreground) 65%, var(--orca-background));
  --pele-surface:color-mix(in srgb, var(--orca-foreground) 8%, var(--orca-background));
  --pele-surface-alt:color-mix(in srgb, var(--orca-foreground) 14%, var(--orca-background));
  --pele-border:color-mix(in srgb, var(--orca-foreground) 40%, var(--orca-background)); }
.md-row { display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1fr); gap:0 12px }
.md-doc.one-side .md-row, .md-doc.stacked .md-row { grid-template-columns:minmax(0, 1fr) }
.md-doc.stacked .md-row[data-change=same] .before, .md-doc.stacked .md-block:empty { display:none }
.md-block { min-width:0; overflow-x:auto; overflow-wrap:anywhere; padding:0 8px; border-left:3px solid transparent }
.md-row:not([data-change=same]) .before:not(:empty) { border-left-color:var(--diff-del); background:var(--diff-del-bg) }
.md-row:not([data-change=same]) .after:not(:empty) { border-left-color:var(--diff-add); background:var(--diff-add-bg) }
.md-block > * { margin:6px 0 }
.md-block pre { font:12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space:pre-wrap; padding:6px 8px; background:var(--diff-fold-bg) }
.md-block table { width:auto; table-layout:auto; border-collapse:collapse }
.md-block th, .md-block td { border:1px solid var(--diff-line-strong); padding:2px 8px; white-space:normal }
.md-block blockquote { margin-left:0; padding-left:10px; border-left:2px solid var(--diff-line-strong) }
.md-block svg { display:block }
.md-block a { text-decoration:underline }
.md-alt, .md-omitted { opacity:.7; font-style:italic }
.md-fold, .md-all { font:inherit; font-size:11px; color:inherit; cursor:pointer; border:0; opacity:.7; background:var(--diff-fold-bg) }
.md-fold { display:block; width:100%; margin:4px 0; padding:2px }
.md-all { padding:1px 8px; border-radius:4px; margin-bottom:6px }
.md-fold:hover, .md-all:hover { opacity:1 }
`;

const cell = (side: 'before' | 'after', block: MarkdownBlock | undefined): HTMLDivElement => {
  const el = document.createElement('div');
  el.className = `md-block ${side}`;
  if (block) el.append(block.draw());
  return el;
};

type Versions = {
  readonly before: boolean;
  readonly after: boolean;
};

const rowEl = (row: BlockRow<MarkdownBlock>, has: Versions): HTMLDivElement => {
  const el = document.createElement('div');
  el.className = 'md-row';
  el.dataset['change'] = row.type;
  if (has.before) el.append(cell('before', row.type === 'added' ? undefined : row.before));
  if (has.after) el.append(cell('after', row.type === 'removed' ? undefined : row.after));
  return el;
};

const button = (cls: string, text: string): HTMLButtonElement => {
  const el = document.createElement('button');
  el.className = cls;
  el.textContent = text;
  return el;
};

export const renderedDiff = (lines: readonly Row[]): HTMLElement => {
  const sides = diffSides(lines);
  const has = { before: sides.before !== undefined, after: sides.after !== undefined };
  const rows = pairBlocks(
    { before: markdownBlocks(sides.before ?? ''), after: markdownBlocks(sides.after ?? '') },
    lines,
  );
  const doc = document.createElement('div');
  doc.className = has.before && has.after ? 'md-doc' : 'md-doc one-side';
  if (rows.every((r) => r.type === 'same')) {
    const same = document.createElement('div');
    same.className = 'msg';
    same.textContent = t('diffRenderedSame');
    doc.append(same);
  }
  // A file on one side only is shown whole: every block of it is a change.
  const segments = foldRows(rows);
  const opened = segments.flatMap((segment) => {
    const els = (): HTMLDivElement[] => segment.rows.map((row) => rowEl(row, has));
    if (!segment.folded) {
      doc.append(...els());
      return [];
    }
    const fold = button('md-fold', t('diffFoldBlocks', { n: segment.rows.length }));
    const open = (): void => fold.replaceWith(...els());
    fold.addEventListener('click', open);
    doc.append(fold);
    return [{ fold, open }];
  });
  if (opened.length > 0) {
    const all = button('md-all', t('diffShowAll'));
    all.addEventListener('click', () => {
      for (const { fold, open } of opened) if (fold.isConnected) open();
      all.remove();
    });
    doc.prepend(all);
  }
  return doc;
};
