import { type Key } from '../core/i18n/i18n';
import { SORT_KEYS, type ListTab, type SortKey } from '../core/panel/listquery';

import { type Child, h, muted } from './dom';
import { setPref } from './persist';
import { t, S, dispatch, render } from './state';

const LABEL: Record<SortKey, Key> = { path: 'sortPath', name: 'sortName', ext: 'sortExt', status: 'sortStatus' };

const setQuery = (tab: ListTab, e: Event): void => {
  if (e.target instanceof HTMLInputElement) dispatch({ type: 'query', tab, text: e.target.value });
  if (!('isComposing' in e && e.isComposing === true)) render();
};

const sortSelect = (tab: ListTab): HTMLElement => {
  const select: HTMLSelectElement = h(
    'select',
    {
      class: 'btn',
      title: t('sortBy'),
      'aria-label': t('sortBy'),
      onchange: () => {
        const key = SORT_KEYS.find((k) => k === select.value);
        if (!key) return;
        setPref('sort', { ...S.sort, [tab]: key });
        render();
      },
    },
    ...SORT_KEYS.map((k) => h('option', { value: k, selected: S.sort[tab] === k }, t(LABEL[k]))),
  );
  return h('span', { class: 'select' }, select);
};

export const listTools = (tab: ListTab, ...extra: Child[]): HTMLElement => {
  return h(
    'div',
    { class: 'row list-tools' },
    h('input', {
      id: `q-${tab}`,
      class: 'search',
      type: 'search',
      value: S.query[tab],
      placeholder: t('searchFiles'),
      'aria-label': t('searchFiles'),
      oninput: (e: Event) => setQuery(tab, e),
      oncompositionend: (e: Event) => setQuery(tab, e),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !S.query[tab]) return;
        e.stopPropagation();
        dispatch({ type: 'query', tab, text: '' });
        render();
      },
    }),
    sortSelect(tab),
    ...extra,
  );
};

export const noMatch = (tab: ListTab): HTMLElement => muted(t('noMatch', { q: S.query[tab].trim() }));

export const searchScope = (tab: ListTab, scope: string): string => (S.query[tab].trim() ? `${scope}?` : scope);
