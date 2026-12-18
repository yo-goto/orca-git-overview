import type { SemanticStatus } from '../core/status';

// ---- DOM helpers
export type Child = Node | string | false | undefined;

const NATIVE_INTERACTIVE = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);

const isListener = (v: unknown): v is EventListener => typeof v === 'function';

type Listeners = {
  readonly [E in keyof HTMLElementEventMap as `on${E}`]?: (ev: HTMLElementEventMap[E]) => void;
};

type CommonProps = Listeners & {
  readonly class?: string | undefined;
  readonly id?: string | undefined;
  readonly title?: string | undefined;
  readonly style?: string | undefined;
  readonly role?: string | undefined;
  readonly tabindex?: number | undefined;
  // The attribute takes these words: a bare `draggable=""` does not make an element draggable.
  readonly draggable?: 'true' | 'false' | undefined;
  readonly [aria: `aria-${string}`]: string | number | undefined;
  readonly [data: `data-${string}`]: string | number | undefined;
};

type TagProps = {
  readonly bdi: { readonly dir?: 'ltr' | 'rtl' | 'auto' | undefined };
  readonly button: { readonly disabled?: boolean | undefined };
  readonly details: { readonly open?: boolean | undefined };
  readonly img: { readonly src?: string | undefined; readonly alt?: string | undefined };
  readonly input: {
    readonly type?: 'checkbox' | 'search' | 'text' | undefined;
    readonly value?: string | undefined;
    readonly placeholder?: string | undefined;
    readonly checked?: boolean | undefined;
    readonly disabled?: boolean | undefined;
  };
  readonly option: { readonly value?: string | undefined; readonly selected?: boolean | undefined };
  readonly textarea: {
    readonly rows?: number | undefined;
    readonly placeholder?: string | undefined;
    readonly disabled?: boolean | undefined;
  };
};

export type Props<K extends keyof HTMLElementTagNameMap> = CommonProps &
  (K extends keyof TagProps ? TagProps[K] : unknown);

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props<NoInfer<K>>,
  ...children: Child[]
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  const attrs: Readonly<Record<string, unknown>> = props ?? {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && isListener(v)) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (typeof v === 'string' || typeof v === 'number') el.setAttribute(k, String(v));
  }
  // Clickable rows and entries (div/span): keyboard focus and activation with Enter/Space.
  if (typeof attrs.onclick === 'function' && !NATIVE_INTERACTIVE.has(tag)) {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    el.tabIndex = 0;
    const target: HTMLElement = el;
    target.addEventListener('keydown', (ev) => {
      // Only if the focus is on the element itself: an inner button handles its own keys.
      if (ev.target !== el || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault();
      el.click();
    });
  }
  for (const c of children) if (c !== false && c !== undefined && c !== '') el.append(c);
  return el;
};

type TextButton = {
  readonly label: string;
  readonly onclick: () => void;
  readonly cls?: string;
  readonly title?: string;
};

export const btn = ({ label, onclick, cls = '', title }: TextButton): HTMLButtonElement =>
  h('button', { class: 'btn ' + cls, onclick, title }, label);

// Icons (Lucide-style strokes, ISC): one <path> per icon, trusted constants.
export const ICONS = {
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  pullRequest: 'M6 9v12M13 6h3a2 2 0 0 1 2 2v7M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  external: 'M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  sort: 'M3 6h12M3 12h8M3 18h4M18 4v16M14 16l4 4 4-4',
  tree: 'M3 3h6v5H3zM6 8v10M6 12h7M6 18h7M15 10h6v4h-6zM15 16h6v4h-6z',
  close: 'M18 6L6 18M6 6l12 12',
  split: 'M3 5h7v14H3zM14 5h7v14h-7z',
  diff: 'M12 3v14M5 10h14M5 21h14',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  folder: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  plus: 'M12 5v14M5 12h14',
  filePlus: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6',
  minus: 'M5 12h14',
  undoCommit: 'M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13M11 17a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  warning: 'M12 3L2 20h20zM12 10v4M12 17h.01',
  eyeOff: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM3 3l18 18',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  filter: 'M22 3H2l8 9.46V19l4 2v-8.54z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM21 21l-5-5',
  branch: 'M6 3v12M18 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM18 9a9 9 0 0 1-9 9',
  gitGraph:
    'M2 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0M5 9v6M2 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 3v18M16 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0M16 15.7A9 9 0 0 0 19 9',
  fileText: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M16 13H8M16 17H8M10 9H8',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
} as const;

const lineIcon = (name: keyof typeof ICONS): string =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;

export const svgIcon = (name: keyof typeof ICONS, cls: string): HTMLElement => {
  const el = h('span', { class: cls });
  el.innerHTML = lineIcon(name);
  return el;
};

export type IconButton = {
  readonly icon: keyof typeof ICONS;
  readonly title: string;
  readonly onclick: () => void;
  /** Set only on a toggle: its on/off state. */
  readonly active?: boolean;
  /** Set only on a button that shows and hides something next to it, such as a confirm row. */
  readonly expanded?: boolean;
};

/** Icon-only button: the text lives in the tooltip (`title`) and in `aria-label`. */
export const iconBtn = ({ icon, title, onclick, active, expanded }: IconButton): HTMLElement => {
  const b = h('button', {
    class: 'btn ico-btn' + (active === true || expanded === true ? ' primary' : ''),
    title,
    'aria-label': title,
    ...(active !== undefined && { 'aria-pressed': String(active) }),
    ...(expanded !== undefined && { 'aria-expanded': String(expanded) }),
    onclick,
  });
  b.innerHTML = lineIcon(icon);
  return b;
};

export const rowBtn = (button: IconButton, cls: string): HTMLElement => {
  const b = iconBtn(button);
  b.classList.add('row-btn', cls);
  keepFromRow(b);
  return b;
};

/** A button on a row or a section header: pressing it must not also press or toggle what holds it. */
export const keepFromRow = (b: HTMLElement): void => {
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });
  b.addEventListener('keydown', (e) => e.stopPropagation());
};

// ---- views
// The class names that panel/style.ts colors by status: chip, pill, dot and file text.
export const statusClass = <P extends 'c' | 'p' | 'd' | 'st'>(
  prefix: P,
  status: SemanticStatus,
): `${P}-${SemanticStatus}` => `${prefix}-${status}`;

export const pill = (label: string, status: SemanticStatus | undefined, title: string): HTMLElement =>
  h('span', { class: `pill ${status ? statusClass('p', status) : 'p-dim'}`, title }, label);

export const muted = (...children: Child[]): HTMLElement => h('div', { class: 'muted' }, ...children);

export const checkbox = (label: string, checked: boolean, onChange: (checked: boolean) => void): HTMLElement => {
  const input: HTMLInputElement = h('input', { type: 'checkbox', checked, onchange: () => onChange(input.checked) });
  return h('label', { class: 'hstack' }, input, label);
};

export const viewToggle = (
  current: 'flat' | 'tree',
  [flat, tree]: [string, string],
  pick: (view: 'flat' | 'tree') => void,
): [HTMLElement, HTMLElement] => [
  iconBtn({ icon: 'list', title: flat, onclick: () => pick('flat'), active: current === 'flat' }),
  iconBtn({ icon: 'tree', title: tree, onclick: () => pick('tree'), active: current === 'tree' }),
];
