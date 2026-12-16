import { parseBookmarks, type Bookmarks } from '../repo/bookmarks';
import type { ChangesLayout } from '../repo/changes';
import { isRecord } from '../unknown';

import { parseSorts, type Sorts } from './listquery';
import { PATH_DISPLAYS, type PathDisplay } from './pathfit';

export const TABS = ['explorer', 'bookmarks', 'changes', 'branches', 'graph', 'pr'] as const;
export type Tab = (typeof TABS)[number];
export type ListView = 'flat' | 'tree';

export const PANE_MIN = 0.1;
export const PANE_MAX = 0.9;

const listView = (v: unknown): ListView => (v === 'flat' ? 'flat' : 'tree');

export type StoredPrefs = {
  readonly onlyDirty: boolean;
  readonly hidden: readonly string[];
  readonly skipSeen: readonly string[];
  readonly repoView: ListView;
  readonly fileView: ListView;
  readonly tab: Tab;
  readonly tabOrder: readonly Tab[];
  readonly graphRemotes: boolean;
  readonly bookmarks: Bookmarks;
  readonly bookmarksChanged: boolean;
  readonly changesBookmarked: boolean;
  readonly allBookmarks: boolean;
  readonly sort: Sorts;
  readonly reposR: number;
  readonly paneR: number;
  readonly selected: string | undefined;
  readonly scroll: number | undefined;
  readonly reposScroll: number | undefined;
  readonly closed: readonly string[];
};

export type ViewSettings = {
  readonly prEnabled: boolean;
  readonly changesLayout: ChangesLayout;
  readonly clickOpens: boolean;
  readonly fileIcons: boolean;
  readonly bookmarkPathDisplay: PathDisplay;
};

const share = (v: unknown, fallback: number): number =>
  typeof v === 'number' && v >= PANE_MIN && v <= PANE_MAX ? v : fallback;

const strings = (v: unknown): readonly string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

export const parseTabOrder = (raw: unknown): readonly Tab[] => {
  const saved = Array.isArray(raw) ? raw : [];
  const known = saved.filter((tab): tab is Tab => TABS.some((id) => id === tab));
  return [...new Set([...known, ...TABS])];
};

export const tabDropSide = (order: readonly Tab[], tab: Tab, target: Tab): 'before' | 'after' | undefined => {
  const from = order.indexOf(tab);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return undefined;
  return from < to ? 'after' : 'before';
};

export const moveTab = (order: readonly Tab[], tab: Tab, target: Tab): readonly Tab[] => {
  const from = order.indexOf(tab);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return order;
  const remaining = order.filter((id) => id !== tab);
  return [...remaining.slice(0, to), tab, ...remaining.slice(to)];
};

export const parsePrefs = (raw: Readonly<Record<string, unknown>>): StoredPrefs => {
  const view = isRecord(raw.view) ? raw.view : {};
  return {
    onlyDirty: raw.onlyDirty === true,
    hidden: strings(raw.hidden),
    skipSeen: strings(raw.skipSeen),
    repoView: listView(raw.repoView),
    fileView: listView(raw.fileView),
    tabOrder: parseTabOrder(raw.tabOrder),
    tab: TABS.find((tab) => tab === raw.tab) ?? 'changes',
    graphRemotes: raw.graphRemotes !== false,
    bookmarks: parseBookmarks(raw.bookmarks),
    bookmarksChanged: raw.bookmarksChanged === true,
    changesBookmarked: raw.changesBookmarked === true,
    allBookmarks: raw.allBookmarks === true,
    sort: parseSorts(raw.sort),
    reposR: share(raw.reposR, 0.4),
    paneR: share(raw.paneR, 0.55),
    selected: typeof view.selected === 'string' && view.selected ? view.selected : undefined,
    scroll: typeof view.scroll === 'number' ? view.scroll : undefined,
    reposScroll: typeof view.reposScroll === 'number' ? view.reposScroll : undefined,
    closed: strings(view.closed),
  };
};

export const parseViewSettings = (raw: Readonly<Record<string, unknown>>): ViewSettings => {
  return {
    prEnabled: raw.pullRequests !== 'off',
    changesLayout: raw.changesLayout === 'split' ? 'split' : 'vscode',
    clickOpens: raw.changesClick === 'open',
    fileIcons: raw.fileIcons === 'material',
    bookmarkPathDisplay: PATH_DISPLAYS.find((d) => d === raw.bookmarkPathDisplay) ?? 'start',
  };
};

export const usesTree = (tab: Tab): boolean => tab === 'explorer' || tab === 'bookmarks';
