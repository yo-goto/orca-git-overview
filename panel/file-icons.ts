import { fileIconName, folderIconName } from '../shared/fileicon';
import { DARK, LIGHT, SVG } from '../shared/fileicon-data';
import { type Key } from '../shared/i18n';
import { t, S } from './state';
import { type Child, h, ICONS } from './dom';

export const stCls = (code: string): string => `st-${code === '?' ? 'q' : code}`;

export function fileIcon(cls: string): HTMLElement {
  const icon = h('span', { class: `ficon ${cls}` });
  icon.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS.file}"/></svg>`;
  return icon;
}

export const iconTheme = () => (document.documentElement.dataset.theme === 'light' ? LIGHT : DARK);

export const themeIcon = (name: string, cls = 'ticon'): HTMLElement =>
  h('img', { class: cls, src: `data:image/svg+xml,${encodeURIComponent(SVG[name])}`, alt: '' });

export const rowIcon = (path: string, cls: string): HTMLElement =>
  S.fileIcons ? themeIcon(fileIconName(iconTheme(), path)) : fileIcon(cls);

export function dirTitle(name: string, title: Child): Child {
  if (!S.fileIcons) return title;
  const theme = iconTheme();
  const icon = (open: boolean) => themeIcon(folderIconName(theme, name, open), open ? 'ticon opened' : 'ticon closed');
  return h('span', {}, icon(false), icon(true), title);
}

export const statusCode = (code: string): HTMLElement =>
  h('span', { class: `code ${stCls(code)}`, title: STATUS_KEY[code] ? t(STATUS_KEY[code]) : code }, code);

export const STATUS_KEY: Record<string, Key> = {
  M: 'stM',
  A: 'stA',
  D: 'stD',
  R: 'stR',
  C: 'stC',
  T: 'stT',
  U: 'stU',
  '?': 'stQ',
};
