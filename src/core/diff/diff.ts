// Unified-diff parser, shared by the .gitdiff editor and the panel.
export type DiffPayload = {
  readonly title: string;
  readonly file: string;
  readonly diff: string;
  /** Absolute path of the repository: where `file` can be opened from. Absent in files written by older versions. */
  readonly repoPath?: string;
  /** The file is missing from the working tree (checked by the worker, e.g. for a commit diff). */
  readonly missing?: boolean;
  /** The worker cut the diff at the limit (400 KB): the user must be told. */
  readonly truncated?: boolean;
  readonly layout?: DiffLayout;
  readonly splitMinWidth?: number;
};

const isPayload = (v: unknown): v is DiffPayload =>
  isRecord(v) &&
  typeof v.title === 'string' &&
  typeof v.file === 'string' &&
  typeof v.diff === 'string' &&
  (v.repoPath === undefined || typeof v.repoPath === 'string') &&
  (v.missing === undefined || typeof v.missing === 'boolean');

export const parsePayload = (text: string): DiffPayload | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return isPayload(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
import { isRecord } from '../unknown';

export type DiffMode = 'split' | 'unified';
export type DiffLayout = 'auto' | DiffMode;

export const SPLIT_MIN_WIDTH = 800;

export const parseLayout = (v: unknown): DiffLayout => (v === 'split' || v === 'unified' ? v : 'auto');

export const parseSplitMinWidth = (v: unknown): number => {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v);
  return Number.isInteger(n) ? Math.min(Math.max(n, 200), 4000) : SPLIT_MIN_WIDTH;
};

export const resolveMode = (layout: DiffLayout, width: number, splitMinWidth = SPLIT_MIN_WIDTH): DiffMode =>
  layout === 'auto' ? (width >= splitMinWidth ? 'split' : 'unified') : layout;

type Kind = 'ctx' | 'del' | 'add' | 'mod';
export type Row = {
  readonly kind: Kind;
  readonly oldNo: number | undefined;
  readonly oldText: string;
  readonly newNo: number | undefined;
  readonly newText: string;
};

export type ParsedDiff = {
  readonly rows: readonly Row[];
  readonly binary: boolean;
  readonly added: number;
  readonly deleted: number;
};

type Line = {
  readonly mark: string;
  readonly text: string;
};

type Block = {
  readonly ctx: string | undefined;
  readonly dels: readonly string[];
  readonly adds: readonly string[];
};

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Context lines one by one; the `-` and `+` lines between two context lines as one block. */
const blocks = (lines: readonly Line[]): readonly Block[] => {
  const isCtx = (i: number): boolean => lines[i]?.mark === ' ';
  const starts = lines.flatMap((_, i) => (isCtx(i) || i === 0 || isCtx(i - 1) ? [i] : []));
  return starts.map((start, j) => {
    const run = lines.slice(start, starts[j + 1] ?? lines.length);
    const [first] = run;
    return first?.mark === ' '
      ? { ctx: first.text, dels: [], adds: [] }
      : {
          ctx: undefined,
          dels: run.filter((l) => l.mark === '-').map((l) => l.text),
          adds: run.filter((l) => l.mark === '+').map((l) => l.text),
        };
  });
};

const blockRows = (b: Block, oldNo: number, newNo: number): readonly Row[] => {
  if (b.ctx !== undefined) return [{ kind: 'ctx', oldNo, oldText: b.ctx, newNo, newText: b.ctx }];
  return Array.from({ length: Math.max(b.dels.length, b.adds.length) }, (_, i) => {
    const d = i < b.dels.length;
    const a = i < b.adds.length;
    return {
      kind: d && a ? 'mod' : d ? 'del' : 'add',
      oldNo: d ? oldNo + i : undefined,
      oldText: b.dels[i] ?? '',
      newNo: a ? newNo + i : undefined,
      newText: b.adds[i] ?? '',
    };
  });
};

const hunkRows = (oldStart: number, newStart: number, body: readonly string[]): readonly Row[] => {
  const list = blocks(
    body.flatMap((line) => {
      const mark = line.charAt(0);
      return mark === '-' || mark === '+' || mark === ' ' ? [{ mark, text: line.slice(1) }] : [];
    }),
  );
  const consumed = (b: Block): readonly [number, number] =>
    b.ctx === undefined ? [b.dels.length, b.adds.length] : [1, 1];
  const starts = list.reduce<readonly (readonly [number, number])[]>(
    (acc, b) => {
      const [o, n] = acc.at(-1) ?? [oldStart, newStart];
      const [dOld, dNew] = consumed(b);
      return [...acc, [o + dOld, n + dNew]];
    },
    [[oldStart, newStart]],
  );
  return list.flatMap((b, i) => {
    const [o, n] = starts[i] ?? [oldStart, newStart];
    return blockRows(b, o, n);
  });
};

export const parseUnified = (diff: string): ParsedDiff => {
  if (/^Binary files .* differ$/m.test(diff) || /^GIT binary patch/m.test(diff))
    return { rows: [], binary: true, added: 0, deleted: 0 };
  const lines = diff.split('\n');
  const heads = lines.flatMap((line, i) => {
    const h = HUNK.exec(line);
    return h ? [{ i, oldStart: Number(h[1]), newStart: Number(h[2]) }] : [];
  });
  const rows = heads.flatMap((h, j) =>
    hunkRows(h.oldStart, h.newStart, lines.slice(h.i + 1, heads[j + 1]?.i ?? lines.length)),
  );
  return {
    rows,
    binary: false,
    added: rows.filter((r) => r.kind === 'add' || r.kind === 'mod').length,
    deleted: rows.filter((r) => r.kind === 'del' || r.kind === 'mod').length,
  };
};

/** The diff deletes the file: git says so, or the new side has no line. */
export const isDeletedDiff = (diff: string): boolean => {
  if (/^deleted file mode/m.test(diff)) return true;
  const { rows, binary } = parseUnified(diff);
  return !binary && rows.length > 0 && rows.every((r) => r.newNo === undefined);
};

/** The repository to open from, only when the file of the diff is still there to open. */
export const openableRepo = (p: DiffPayload): string | undefined =>
  p.repoPath !== undefined && p.repoPath !== '' && p.missing !== true && !isDeletedDiff(p.diff)
    ? p.repoPath
    : undefined;
