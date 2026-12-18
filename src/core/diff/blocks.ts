// Pairs and folds the blocks of the two versions of a document, for the rendered diff.

import type { Row } from './diff';

export const isMarkdownPath = (file: string): boolean => /\.(md|markdown)$/i.test(file);

type Sides = {
  readonly before: string | undefined;
  readonly after: string | undefined;
};

const text = (lines: readonly string[]): string | undefined => (lines.length === 0 ? undefined : lines.join('\n'));

/** The two versions of the file, from a diff with full context; `undefined` for a side without lines. */
export const diffSides = (rows: readonly Row[]): Sides => ({
  before: text(rows.flatMap((r) => (r.oldNo === undefined ? [] : [r.oldText]))),
  after: text(rows.flatMap((r) => (r.newNo === undefined ? [] : [r.newText]))),
});

/** How many lines the YAML frontmatter at the top takes, its two fences included; 0 without one. */
export const frontmatterLength = (lines: readonly string[]): number => {
  if (lines[0]?.trimEnd() !== '---') return 0;
  const close = lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---');
  return close + 1;
};

export type Block = {
  /** 1-based line of the block's first line in its version. */
  readonly line: number;
  readonly kind: string;
  readonly source: string;
};

// oxfmt-ignore
export type BlockRow<B extends Block> =
  | { readonly type: 'same'; readonly before: B; readonly after: B }
  | { readonly type: 'changed'; readonly before: B; readonly after: B }
  | { readonly type: 'removed'; readonly before: B }
  | { readonly type: 'added'; readonly after: B };

export type Segment<B extends Block> = {
  readonly folded: boolean;
  readonly rows: readonly BlockRow<B>[];
};

type Versions<B extends Block> = {
  readonly before: readonly B[];
  readonly after: readonly B[];
};

type Pairing<B extends Block> = {
  /** How many blocks of `after` are already placed. */
  readonly used: number;
  readonly rows: readonly BlockRow<B>[];
};

const added = <B extends Block>(blocks: readonly B[]): readonly BlockRow<B>[] =>
  blocks.map((after) => ({ type: 'added', after }));

/** The blocks between two unchanged ones: paired in order with a block of the same kind, when there is one. */
const pairGap = <B extends Block>({ before, after }: Versions<B>): readonly BlockRow<B>[] => {
  const done = before.reduce<Pairing<B>>(
    ({ used, rows }, b) => {
      const at = after.findIndex((a, i) => i >= used && a.kind === b.kind);
      const a = after[at];
      if (!a) return { used, rows: [...rows, { type: 'removed', before: b }] };
      const type = a.source === b.source ? 'same' : 'changed';
      return { used: at + 1, rows: [...rows, ...added(after.slice(used, at)), { type, before: b, after: a }] };
    },
    { used: 0, rows: [] },
  );
  return [...done.rows, ...added(after.slice(done.used))];
};

type Anchor = {
  readonly b: number;
  readonly a: number;
};

/**
 * `lines` are the rows of the text diff with full context: a block is unchanged when git kept its first
 * line and the block starting there on the other side reads the same.
 */
export const pairBlocks = <B extends Block>(
  { before, after }: Versions<B>,
  lines: readonly Row[],
): readonly BlockRow<B>[] => {
  const kept = new Map(lines.flatMap((r) => (r.kind === 'ctx' ? [[r.oldNo, r.newNo] as const] : [])));
  const starts = new Map(after.map((a, i) => [a.line, i] as const));
  const anchors = before.flatMap((block, b): readonly Anchor[] => {
    const newNo = kept.get(block.line);
    const a = newNo === undefined ? undefined : starts.get(newNo);
    const other = a === undefined ? undefined : after[a];
    return a !== undefined && other?.kind === block.kind && other.source === block.source ? [{ b, a }] : [];
  });
  const ends = [...anchors, { b: before.length, a: after.length }];
  return ends.flatMap((end, i) => {
    const prev = anchors[i - 1];
    const gap = pairGap({
      before: before.slice(prev ? prev.b + 1 : 0, end.b),
      after: after.slice(prev ? prev.a + 1 : 0, end.a),
    });
    const b = before[end.b];
    const a = after[end.a];
    return b && a ? [...gap, { type: 'same' as const, before: b, after: a }] : gap;
  });
};

// A heading that was added is a change itself, so only the headings of the old version need looking up.
const isOldHeading = <B extends Block>(row: BlockRow<B>): boolean =>
  row.type !== 'added' && row.before.kind === 'heading';

/** Keeps the changed blocks, one block around each, and the headings above them; folds the rest. */
export const foldRows = <B extends Block>(rows: readonly BlockRow<B>[]): readonly Segment<B>[] => {
  const changed = rows.flatMap((r, i) => (r.type === 'same' ? [] : [i]));
  const shown = new Set(
    changed.flatMap((i) => [i - 1, i, i + 1, rows.slice(0, i).map(isOldHeading).lastIndexOf(true)]),
  );
  const starts = rows.flatMap((_, i) => (i === 0 || shown.has(i) !== shown.has(i - 1) ? [i] : []));
  return starts.map((start, j) => ({ folded: !shown.has(start), rows: rows.slice(start, starts[j + 1]) }));
};
