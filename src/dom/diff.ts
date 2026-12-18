import { isMarkdownPath } from '../core/diff/blocks';
import { openableRepo, parseUnified, type DiffMode, type DiffPayload, type Row } from '../core/diff/diff';
// Side-by-side/unified renderer, shared by the .gitdiff editor and the panel.
import { t } from '../core/i18n/i18n';

import { RENDERED_CSS, renderedDiff } from './rendered-diff';

const FOLD_MIN = 14;
const FOLD_KEEP = 3;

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
header.dh .dr { margin-left:auto; display:flex; gap:8px; align-items:baseline }
header.dh .dr button.open { font:inherit; font-size:11px; padding:1px 8px; border:1px solid var(--diff-line-strong); border-radius:4px; color:inherit; background:none; opacity:.7; cursor:pointer }
header.dh .dr button.open:hover:enabled { opacity:1 }
header.dh .dr button.open:disabled { opacity:.4; cursor:default }
header.dh .dl { display:flex; border:1px solid var(--diff-line-strong); border-radius:4px; overflow:hidden }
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
.pick { display:flex; flex-direction:column; align-items:flex-start; gap:4px; padding:0 16px }
.pick button { font:inherit; padding:2px 8px; border:1px solid var(--diff-line-strong); border-radius:4px; color:inherit; background:none; cursor:pointer; text-align:left }
.msg.warn { opacity:1; padding:8px 16px; background:var(--diff-warn-bg) }
header.dh .dl button:disabled { opacity:.4; cursor:default }
${RENDERED_CSS}`;

const cell = (cls: string, text: string): HTMLTableCellElement => {
  const td = document.createElement('td');
  td.className = cls;
  td.textContent = text;
  return td;
};

type UnifiedLine = {
  readonly cls: string;
  readonly oldNo: number | undefined;
  readonly newNo: number | undefined;
  readonly sign: string;
  readonly text: string;
};

const unifiedEls = (r: Row): HTMLTableRowElement[] => {
  const mk = ({ cls, oldNo, newNo, sign, text }: UnifiedLine) => {
    const tr = document.createElement('tr');
    tr.className = cls;
    tr.append(
      cell('n', oldNo === undefined ? '' : String(oldNo)),
      cell('n nw gap', newNo === undefined ? '' : String(newNo)),
      cell('t u', sign + text),
    );
    return tr;
  };
  if (r.kind === 'ctx') return [mk({ cls: 'ctx', oldNo: r.oldNo, newNo: r.newNo, sign: ' ', text: r.oldText })];
  const out: HTMLTableRowElement[] = [];
  if (r.kind === 'del' || r.kind === 'mod')
    out.push(mk({ cls: 'del', oldNo: r.oldNo, newNo: undefined, sign: '-', text: r.oldText }));
  if (r.kind === 'add' || r.kind === 'mod')
    out.push(mk({ cls: 'add', oldNo: undefined, newNo: r.newNo, sign: '+', text: r.newText }));
  return out;
};

const rowEl = (r: Row): HTMLTableRowElement => {
  const tr = document.createElement('tr');
  tr.className = r.kind;
  tr.append(
    cell('n o', r.oldNo === undefined ? '' : String(r.oldNo)),
    cell('t o', r.oldText),
    cell('n nw gap', r.newNo === undefined ? '' : String(r.newNo)),
    cell('t nw', r.newText),
  );
  return tr;
};

export const markMode = (root: HTMLElement, mode: DiffMode): void => {
  for (const b of root.querySelectorAll<HTMLButtonElement>('header.dh .modes button'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
};

export type DocView = 'text' | 'rendered';

export type ViewSwitch = {
  readonly current: DocView;
  readonly onView: (view: DocView) => void;
};

type DiffView = {
  /** Given for the files that have a rendered view. */
  readonly view?: ViewSwitch | undefined;
  readonly mode?: DiffMode;
  readonly onMode?: (mode: DiffMode) => void;
  /** Opens the file of the diff; resolves to the text to show when it could not be opened ('' when it was). */
  readonly onOpenFile?: (() => Promise<string>) | undefined;
};

const openButton = (p: DiffPayload, onOpenFile: () => Promise<string>, notice: HTMLElement): HTMLButtonElement => {
  const btn = document.createElement('button');
  btn.className = 'open';
  btn.textContent = t('diffOpenFile');
  const enabled = openableRepo(p) !== undefined;
  btn.disabled = !enabled;
  if (!enabled) btn.title = t('diffOpenFileGone');
  btn.addEventListener('click', () => {
    notice.textContent = '';
    void onOpenFile().then((text) => {
      notice.textContent = text;
    });
  });
  return btn;
};

const viewButtons = ({ current, onView }: ViewSwitch, available: boolean): HTMLElement => {
  const buttons = document.createElement('div');
  buttons.className = 'dl';
  for (const view of ['text', 'rendered'] as const) {
    const btn = document.createElement('button');
    btn.textContent = t(view === 'text' ? 'diffViewText' : 'diffViewRendered');
    btn.disabled = view === 'rendered' && !available;
    btn.setAttribute('aria-pressed', String(view === current));
    btn.addEventListener('click', () => onView(view));
    buttons.append(btn);
  }
  return buttons;
};

/** Whether the diff has a rendered view to switch to. */
export const hasRenderedView = (p: DiffPayload): boolean => {
  const { rows, binary } = parseUnified(p.diff);
  return isMarkdownPath(p.file) && !binary && rows.length > 0;
};

export const renderDiff = (
  root: HTMLElement,
  p: DiffPayload,
  { mode = 'split', onMode, onOpenFile, view }: DiffView = {},
): void => {
  root.replaceChildren();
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
  const actions = document.createElement('div');
  actions.className = 'dr';
  if (onOpenFile) {
    const notice = part('span', 'open-notice', '');
    notice.setAttribute('role', 'status');
    actions.append(notice, openButton(p, onOpenFile, notice));
  }
  head.append(actions);
  root.append(head);
  if (p.truncated === true) {
    const w = document.createElement('div');
    w.className = 'msg warn';
    w.textContent = view ? `${t('diffTruncated')} ${t('diffRenderedTruncated')}` : t('diffTruncated');
    root.append(w);
  }
  if (binary || rows.length === 0) {
    const m = document.createElement('div');
    m.className = 'msg';
    m.textContent = binary ? t('diffBinary') : t('diffNone');
    root.append(m);
    return;
  }
  if (view) actions.append(viewButtons(view, p.truncated !== true));
  if (view?.current === 'rendered') {
    root.append(renderedDiff(rows));
    return;
  }
  if (onMode) {
    const dl = document.createElement('div');
    dl.className = 'dl modes';
    for (const m of ['split', 'unified'] as const) {
      const btn = document.createElement('button');
      btn.dataset.mode = m;
      btn.textContent = t(m === 'split' ? 'diffSplit' : 'diffUnified');
      btn.addEventListener('click', () => onMode(m));
      dl.append(btn);
    }
    actions.append(dl);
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
    const first = rows.at(i);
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
      for (const r of run) tbody.append(...els(r));
    } else {
      const head = atStart ? 0 : FOLD_KEEP;
      const tail = atEnd ? 0 : FOLD_KEEP;
      for (const r of run.slice(0, head)) tbody.append(...els(r));
      const hidden = run.slice(head, run.length - tail);
      const fold = document.createElement('tr');
      fold.className = 'fold';
      const td = cell('', t('diffFold', { n: hidden.length }));
      td.colSpan = mode === 'split' ? 4 : 3;
      fold.append(td);
      fold.addEventListener('click', () => fold.replaceWith(...hidden.flatMap(els)));
      tbody.append(fold);
      for (const r of run.slice(run.length - tail)) tbody.append(...els(r));
    }
    i = j;
  }
  root.append(table);
};
