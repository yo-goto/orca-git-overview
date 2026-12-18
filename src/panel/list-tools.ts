import { type Key } from '../core/i18n/i18n';
import { SORT_KEYS, type ListTab, type SearchTab, type SortKey } from '../core/panel/listquery';

import { type Child, h, iconBtn, muted, svgIcon } from './dom';
import { searchContents } from './loaders';
import { setPref } from './persist';
import { t, S, dispatch, dispatchQuietly, renderNow } from './state';

const LABEL: Record<SortKey, Key> = { path: 'sortPath', name: 'sortName', ext: 'sortExt', status: 'sortStatus' };

export type SearchTools = {
  readonly id: string;
  readonly query: string;
  /** `composing` while a Japanese conversion is open: redrawing then would end it. */
  readonly onQuery: (text: string, composing: boolean) => void;
  readonly sort: SortKey;
  readonly onSort: (key: SortKey) => void;
  /** For a list whose box can also search the contents of the files. */
  readonly contents?: { readonly on: boolean; readonly toggle: () => void; readonly search: () => void };
};

const sortSelect = (current: SortKey, onSort: SearchTools['onSort']): HTMLElement => {
  const select: HTMLSelectElement = h(
    'select',
    {
      class: 'btn',
      title: t('sortBy'),
      'aria-label': t('sortBy'),
      onchange: () => {
        const key = SORT_KEYS.find((k) => k === select.value);
        if (key) onSort(key);
      },
    },
    ...SORT_KEYS.map((k) => h('option', { value: k, selected: current === k }, t(LABEL[k]))),
  );
  const icon = svgIcon('sort', 'sort-icon');
  icon.setAttribute('aria-hidden', 'true');
  return h('span', { class: 'select sort-control' }, select, icon);
};

const contentsToggle = (id: string, contents: NonNullable<SearchTools['contents']>): HTMLElement =>
  iconBtn({
    icon: 'fileText',
    title: t('tipContentSearch'),
    active: contents.on,
    onclick: () => {
      contents.toggle();
      document.getElementById(id)?.focus();
    },
  });

export type SearchBox = {
  readonly id: string;
  readonly query: string;
  readonly label: string;
  readonly onQuery: SearchTools['onQuery'];
  readonly onEnter?: (() => void) | undefined;
  /** Escape on an empty box. */
  readonly onDismiss?: (() => void) | undefined;
};

export const searchBox = ({ id, query, label, onQuery, onEnter, onDismiss }: SearchBox): HTMLElement => {
  const input = (e: Event): void => {
    if (e.target instanceof HTMLInputElement) onQuery(e.target.value, 'isComposing' in e && e.isComposing === true);
  };
  return h('input', {
    id,
    'data-key': id,
    class: 'search',
    type: 'search',
    value: query,
    placeholder: label,
    'aria-label': label,
    oninput: input,
    oncompositionend: input,
    onkeydown: (e: KeyboardEvent) => {
      // Enter and Escape also end a Japanese conversion: only those outside one act on the box.
      if (e.key === 'Enter' && !e.isComposing && onEnter) {
        e.preventDefault();
        onEnter();
        return;
      }
      if (e.key !== 'Escape') return;
      if (query) {
        e.stopPropagation();
        onQuery('', false);
      } else if (onDismiss && !e.isComposing) {
        e.stopPropagation();
        onDismiss();
      }
    },
  });
};

export const searchTools = (tools: SearchTools, ...extra: Child[]): HTMLElement => {
  const { id, query, onQuery, sort, onSort, contents } = tools;
  return h(
    'div',
    { class: 'hstack list-tools' },
    contents && contentsToggle(id, contents),
    searchBox({
      id,
      query,
      label: contents?.on === true ? t('searchContents') : t('searchFiles'),
      onQuery,
      onEnter: contents?.on === true ? contents.search : undefined,
    }),
    sortSelect(sort, onSort),
    ...extra,
  );
};

/**
 * Redraws for new results, and shows them from the first one: with the search box stuck to the top, the
 * kept scroll position would leave the start of the new list above the pane.
 */
const redrawFromListStart = (id: string): void => {
  renderNow();
  const tools = document.getElementById(id)?.closest<HTMLElement>('.list-tools');
  const body = tools?.closest('.pane-body');
  if (!tools || !body) return;
  // While stuck the box reports the top of the pane: unstuck for a moment, it tells where it belongs.
  tools.style.position = 'static';
  const above = body.getBoundingClientRect().top - tools.getBoundingClientRect().top;
  tools.style.position = '';
  if (above > 0) body.scrollTop -= above;
};

const isSearchTab = (tab: ListTab): tab is SearchTab => tab !== 'changes';

const tabContents = (tab: SearchTab): NonNullable<SearchTools['contents']> => {
  const on = S.searchMode[tab] === 'content';
  return {
    on,
    toggle: () => dispatch({ type: 'searchMode', tab, mode: on ? 'path' : 'content' }),
    search: () => {
      void searchContents(tab);
      redrawFromListStart(`q-${tab}`);
    },
  };
};

export const listTools = (tab: ListTab, ...extra: Child[]): HTMLElement =>
  searchTools(
    {
      id: `q-${tab}`,
      query: S.query[tab],
      onQuery: (text, composing) => {
        const change = { type: 'query', tab, text } as const;
        if (composing) {
          dispatchQuietly(change);
          return;
        }
        dispatch(change);
        // In content mode typing does not change the list: Enter does.
        if (!isSearchTab(tab) || S.searchMode[tab] !== 'content') redrawFromListStart(`q-${tab}`);
      },
      sort: S.sort[tab],
      onSort: (key) => {
        setPref('sort', { ...S.sort, [tab]: key });
      },
      ...(isSearchTab(tab) ? { contents: tabContents(tab) } : {}),
    },
    ...extra,
  );

export const noMatch = (tab: ListTab): HTMLElement => muted(t('noMatch', { q: S.query[tab].trim() }));

export const searchScope = (tab: ListTab, scope: string): string => {
  const filtered =
    isSearchTab(tab) && S.searchMode[tab] === 'content' ? S.grep[tab] !== undefined : S.query[tab].trim() !== '';
  return filtered ? `${scope}?` : scope;
};
