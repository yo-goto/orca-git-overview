// Parser unified-diff e renderer affiancato/unificato, condivisi dall'editor .gitdiff e dal pannello.
export interface DiffPayload {
  title: string;
  file: string;
  diff: string;
  /** Il worker ha tagliato il diff al limite (400 KB): va detto all'utente. */
  truncated?: boolean;
  /** Lingua dei testi dell'editor (l'editor isolato non legge i setting). */
  lang?: Lang;
  layout?: DiffLayout;
  splitMinWidth?: number;
}

const isPayload = (v: unknown): v is DiffPayload =>
  isRecord(v) && typeof v.title === 'string' && typeof v.file === 'string' && typeof v.diff === 'string';

export function parsePayload(text: string): DiffPayload | null {
  try {
    const value: unknown = JSON.parse(text);
    return isPayload(value) ? value : null;
  } catch {
    return null;
  }
}
import { makeT, type Lang } from './i18n';
import { isRecord } from './unknown';

export type DiffMode = 'split' | 'unified';
export type DiffLayout = 'auto' | DiffMode;

export const SPLIT_MIN_WIDTH = 800;

export const parseLayout = (v: unknown): DiffLayout => (v === 'split' || v === 'unified' ? v : 'auto');

export function parseSplitMinWidth(v: unknown): number {
  const n = v == null || v === '' ? NaN : Number(v);
  return Number.isInteger(n) ? Math.min(Math.max(n, 200), 4000) : SPLIT_MIN_WIDTH;
}

export const resolveMode = (layout: DiffLayout, width: number, splitMinWidth = SPLIT_MIN_WIDTH): DiffMode =>
  layout === 'auto' ? (width >= splitMinWidth ? 'split' : 'unified') : layout;

type Kind = 'ctx' | 'del' | 'add' | 'mod';
export interface Row {
  kind: Kind;
  oldNo: number | null;
  oldText: string;
  newNo: number | null;
  newText: string;
}

const FOLD_MIN = 14;
const FOLD_KEEP = 3;

export function parseUnified(diff: string): { rows: Row[]; binary: boolean; added: number; deleted: number } {
  const rows: Row[] = [];
  let oldNo = 0;
  let newNo = 0;
  let dels: string[] = [];
  let adds: string[] = [];
  let added = 0;
  let deleted = 0;
  let inHunk = false;
  const flush = () => {
    const n = Math.max(dels.length, adds.length);
    for (let i = 0; i < n; i++) {
      const d = i < dels.length;
      const a = i < adds.length;
      rows.push({
        kind: d && a ? 'mod' : d ? 'del' : 'add',
        oldNo: d ? oldNo++ : null,
        oldText: dels[i] ?? '',
        newNo: a ? newNo++ : null,
        newText: adds[i] ?? '',
      });
    }
    deleted += dels.length;
    added += adds.length;
    dels = [];
    adds = [];
  };
  if (/^Binary files .* differ$/m.test(diff) || /^GIT binary patch/m.test(diff)) {
    return { rows, binary: true, added, deleted };
  }
  for (const line of diff.split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (h) {
      flush();
      oldNo = Number(h[1]);
      newNo = Number(h[2]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    const c = line[0];
    if (c === '-') dels.push(line.slice(1));
    else if (c === '+') adds.push(line.slice(1));
    else if (c === ' ') {
      flush();
      rows.push({ kind: 'ctx', oldNo: oldNo++, oldText: line.slice(1), newNo: newNo++, newText: line.slice(1) });
    }
  }
  flush();
  return { rows, binary: false, added, deleted };
}

export const DIFF_CSS = `
:root { color-scheme: light dark;
  --diff-add:#3fb950; --diff-del:#f85149;
  --diff-line:rgba(128,128,128,.3); --diff-line-strong:rgba(128,128,128,.4); --diff-pressed:rgba(128,128,128,.25);
  --diff-add-bg:rgba(63,185,80,.18); --diff-del-bg:rgba(248,81,73,.18); --diff-blank-bg:rgba(128,128,128,.10); --diff-fold-bg:rgba(128,128,128,.12); --diff-warn-bg:rgba(210,153,34,.2) }
body { margin:0; font:12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  color:var(--orca-foreground); background:var(--orca-background); }
header.dh { position:sticky; top:0; z-index:1; padding:8px 12px; display:flex; gap:12px; align-items:baseline;
  background:var(--orca-background); border-bottom:1px solid var(--diff-line); }
header.dh b { font-weight:600 } header.dh span { opacity:.7 }
.add-n { color:var(--diff-add) } .del-n { color:var(--diff-del) }
header.dh .dl { margin-left:auto; display:flex; border:1px solid var(--diff-line-strong); border-radius:4px; overflow:hidden }
header.dh .dl button { font:inherit; font-size:11px; padding:1px 8px; border:0; color:inherit; background:none; opacity:.7; cursor:pointer }
header.dh .dl button + button { border-left:1px solid var(--diff-line-strong) }
header.dh .dl button:hover { opacity:1 }
header.dh .dl button[aria-pressed=true] { opacity:1; background:var(--diff-pressed) }
table { width:100%; border-collapse:collapse; table-layout:fixed }
td { vertical-align:top; padding:0 6px; white-space:pre-wrap; overflow-wrap:anywhere }
td.n { text-align:right; opacity:.5; user-select:none }
tr.del td.u { background:var(--diff-del-bg) }
tr.add td.u { background:var(--diff-add-bg) }
td.gap { border-left:1px solid var(--diff-line) }
tr.del td.o, tr.mod td.o { background:var(--diff-del-bg) }
tr.add td.nw, tr.mod td.nw { background:var(--diff-add-bg) }
tr.del td.nw, tr.add td.o { background:var(--diff-blank-bg) }
tr.fold td { text-align:center; padding:2px; cursor:pointer; opacity:.7; background:var(--diff-fold-bg) }
tr.fold:hover td { opacity:1 }
.msg { padding:16px; opacity:.7 }
.msg.warn { opacity:1; padding:8px 16px; background:var(--diff-warn-bg) }
`;

function cell(cls: string, text: string): HTMLTableCellElement {
  const td = document.createElement('td');
  td.className = cls;
  td.textContent = text;
  return td;
}

function unifiedEls(r: Row): HTMLTableRowElement[] {
  const mk = (cls: string, no1: number | null, no2: number | null, sign: string, text: string) => {
    const tr = document.createElement('tr');
    tr.className = cls;
    tr.append(
      cell('n', no1 === null ? '' : String(no1)),
      cell('n nw gap', no2 === null ? '' : String(no2)),
      cell('t u', sign + text),
    );
    return tr;
  };
  if (r.kind === 'ctx') return [mk('ctx', r.oldNo, r.newNo, ' ', r.oldText)];
  const out: HTMLTableRowElement[] = [];
  if (r.kind === 'del' || r.kind === 'mod') out.push(mk('del', r.oldNo, null, '-', r.oldText));
  if (r.kind === 'add' || r.kind === 'mod') out.push(mk('add', null, r.newNo, '+', r.newText));
  return out;
}

function rowEl(r: Row): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.className = r.kind;
  tr.append(
    cell('n o', r.oldNo === null ? '' : String(r.oldNo)),
    cell('t o', r.oldText),
    cell('n nw gap', r.newNo === null ? '' : String(r.newNo)),
    cell('t nw', r.newText),
  );
  return tr;
}

export function markMode(root: HTMLElement, mode: DiffMode): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>('header.dh .dl button'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
}

export function renderDiff(
  root: HTMLElement,
  p: DiffPayload,
  mode: DiffMode = 'split',
  onMode?: (mode: DiffMode) => void,
): void {
  root.replaceChildren();
  const t = makeT(p.lang ?? 'en');
  const { rows, binary, added, deleted } = parseUnified(p.diff);
  const head = document.createElement('header');
  head.className = 'dh';
  const part = (tag: 'b' | 'span', cls: string, text: string): HTMLElement => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.textContent = text;
    return el;
  };
  head.append(
    part('b', '', p.file),
    part('span', '', p.title),
    part('span', 'add-n', `+${added}`),
    part('span', 'del-n', `-${deleted}`),
  );
  root.append(head);
  if (p.truncated) {
    const w = document.createElement('div');
    w.className = 'msg warn';
    w.textContent = t('diffTruncated');
    root.append(w);
  }
  if (binary || rows.length === 0) {
    const m = document.createElement('div');
    m.className = 'msg';
    m.textContent = binary ? t('diffBinary') : t('diffNone');
    root.append(m);
    return;
  }
  if (onMode) {
    const dl = document.createElement('div');
    dl.className = 'dl';
    for (const m of ['split', 'unified'] as const) {
      const btn = document.createElement('button');
      btn.dataset.mode = m;
      btn.textContent = t(m === 'split' ? 'diffSplit' : 'diffUnified');
      btn.addEventListener('click', () => onMode(m));
      dl.append(btn);
    }
    head.append(dl);
    markMode(root, mode);
  }
  const els = (r: Row): HTMLTableRowElement[] => (mode === 'split' ? [rowEl(r)] : unifiedEls(r));
  const tbody = document.createElement('tbody');
  const table = document.createElement('table');
  const digits = rows.reduce((max, r) => Math.max(max, String(r.oldNo ?? '').length, String(r.newNo ?? '').length), 0);
  const cols = document.createElement('colgroup');
  for (const numbered of mode === 'split' ? [true, false, true, false] : [true, true, false]) {
    const col = document.createElement('col');
    if (numbered) col.style.width = `calc(${digits}ch + 14px)`;
    cols.append(col);
  }
  table.append(cols, tbody);
  let i = 0;
  while (i < rows.length) {
    const first = rows[i];
    if (first && first.kind !== 'ctx') {
      tbody.append(...els(first));
      i++;
      continue;
    }
    let j = i;
    while (rows[j]?.kind === 'ctx') j++;
    const run = rows.slice(i, j);
    const atStart = i === 0;
    const atEnd = j === rows.length;
    if (run.length < FOLD_MIN) {
      run.forEach((r) => tbody.append(...els(r)));
    } else {
      const head = atStart ? 0 : FOLD_KEEP;
      const tail = atEnd ? 0 : FOLD_KEEP;
      run.slice(0, head).forEach((r) => tbody.append(...els(r)));
      const hidden = run.slice(head, run.length - tail);
      const fold = document.createElement('tr');
      fold.className = 'fold';
      const td = cell('', t('diffFold', { n: hidden.length }));
      td.colSpan = mode === 'split' ? 4 : 3;
      fold.append(td);
      fold.addEventListener('click', () => fold.replaceWith(...hidden.flatMap(els)));
      tbody.append(fold);
      run.slice(run.length - tail).forEach((r) => tbody.append(...els(r)));
    }
    i = j;
  }
  root.append(table);
}
