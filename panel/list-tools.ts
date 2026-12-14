import { type Key } from '../core/i18n/i18n';
import { SORT_KEYS, type ListTab, type SearchTab, type SortKey } from '../core/panel/listquery';

import { type Child, h, iconBtn, muted, svgIcon } from './dom';
import { searchContents } from './loaders';
import { setPref } from './persist';
import { t, S, dispatch, dispatchQuietly } from './state';

const LABEL: Record<SortKey, Key> = { path: 'sortPath', name: 'sortName', ext: 'sortExt', status: 'sortStatus' };

const setQuery = (tab: ListTab, e: Event): void => {
  if (!(e.target instanceof HTMLInputElement)) return;
  const change = { type: 'query', tab, text: e.target.value } as const;
  // Redrawing during a Japanese conversion would end it.
  if ('isComposing' in e && e.isComposing === true) dispatchQuietly(change);
  else dispatch(change);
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
      },
    },
    ...SORT_KEYS.map((k) => h('option', { value: k, selected: S.sort[tab] === k }, t(LABEL[k]))),
  );
  const icon = svgIcon('sort', 'sort-icon');
  icon.setAttribute('aria-hidden', 'true');
  return h('span', { class: 'select sort-control' }, select, icon);
};

const isSearchTab = (tab: ListTab): tab is SearchTab => tab !== 'changes';

const contentsToggle = (tab: SearchTab): HTMLElement => {
  const on = S.searchMode[tab] === 'content';
  return iconBtn({
    icon: 'fileText',
    title: t('tipContentSearch'),
    active: on,
    onclick: () => {
      dispatch({ type: 'searchMode', tab, mode: on ? 'path' : 'content' });
      document.getElementById(`q-${tab}`)?.focus();
    },
  });
};

const onKey = (tab: ListTab, e: KeyboardEvent): void => {
  // Enter also ends a Japanese conversion: only an Enter outside one searches.
  if (e.key === 'Enter' && !e.isComposing && isSearchTab(tab) && S.searchMode[tab] === 'content') {
    e.preventDefault();
    void searchContents(tab);
    return;
  }
  if (e.key !== 'Escape' || !S.query[tab]) return;
  e.stopPropagation();
  dispatch({ type: 'query', tab, text: '' });
};

export const listTools = (tab: ListTab, ...extra: Child[]): HTMLElement => {
  const label = isSearchTab(tab) && S.searchMode[tab] === 'content' ? t('searchContents') : t('searchFiles');
  return h(
    'div',
    { class: 'hstack list-tools' },
    isSearchTab(tab) && contentsToggle(tab),
    h('input', {
      id: `q-${tab}`,
      class: 'search',
      type: 'search',
      value: S.query[tab],
      placeholder: label,
      'aria-label': label,
      oninput: (e: Event) => setQuery(tab, e),
      oncompositionend: (e: Event) => setQuery(tab, e),
      onkeydown: (e: KeyboardEvent) => onKey(tab, e),
    }),
    sortSelect(tab),
    ...extra,
  );
};

export const noMatch = (tab: ListTab): HTMLElement => muted(t('noMatch', { q: S.query[tab].trim() }));

export const searchScope = (tab: ListTab, scope: string): string => {
  const filtered =
    isSearchTab(tab) && S.searchMode[tab] === 'content' ? S.grep[tab] !== undefined : S.query[tab].trim() !== '';
  return filtered ? `${scope}?` : scope;
};
