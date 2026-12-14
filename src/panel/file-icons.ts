import { DARK, LIGHT, SVG } from '../core/fileicon/data';
import { fileIconName, folderIconName } from '../core/fileicon/fileicon';
import { type Key } from '../core/i18n/i18n';
import { statusOfLetter } from '../core/status';

import { type Child, h, svgIcon, statusClass } from './dom';
import { t, S } from './state';

export const stCls = (statusLetter: string): string => {
  const status = statusOfLetter(statusLetter);
  return status ? statusClass('st', status) : '';
};

const fileIcon = (cls: string): HTMLElement => {
  return svgIcon('file', `ficon ${cls}`);
};

const iconTheme = () => (document.documentElement.dataset.theme === 'light' ? LIGHT : DARK);

const themeIcon = (name: string, cls = 'ticon'): HTMLElement =>
  h('img', { class: cls, src: `data:image/svg+xml,${encodeURIComponent(SVG[name] ?? '')}`, alt: '' });

export const rowIcon = (path: string, cls: string): HTMLElement =>
  S.fileIcons ? themeIcon(fileIconName(iconTheme(), path)) : fileIcon(cls);

export const dirTitle = (name: string, title: Child): Child => {
  if (!S.fileIcons) return title;
  const theme = iconTheme();
  const icon = (open: boolean) => themeIcon(folderIconName(theme, name, open), open ? 'ticon opened' : 'ticon closed');
  return h('span', {}, icon(false), icon(true), title);
};

export const viewStatusLetter = (statusLetter: string): HTMLElement => {
  const key = STATUS_KEY[statusLetter];
  return h('span', { class: `status-letter ${stCls(statusLetter)}`, title: key ? t(key) : statusLetter }, statusLetter);
};

const STATUS_KEY: Record<string, Key> = {
  M: 'stM',
  A: 'stA',
  D: 'stD',
  R: 'stR',
  C: 'stC',
  T: 'stT',
  U: 'stU',
  '?': 'stQ',
};

export const letteredDirTitle = (name: string, statusLetter: string | undefined, label: Child = name): Child =>
  dirTitle(name, statusLetter !== undefined ? h('span', { class: stCls(statusLetter) }, label) : label);
