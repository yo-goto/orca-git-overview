import { parseBookmarks, type Bookmarks } from '../repo/bookmarks';
import type { ChangesLayout } from '../repo/changes';
import { isRecord } from '../unknown';

import { parseSorts, type Sorts } from './listquery';

export type Tab = 'changes' | 'branches' | 'graph' | 'explorer' | 'bookmarks';
export type ListView = 'flat' | 'tree';

export const PANE_MIN = 0.1;
export const PANE_MAX = 0.9;

const TABS: readonly Tab[] = ['changes', 'branches', 'graph', 'explorer', 'bookmarks'];
const listView = (v: unknown): ListView => (v === 'flat' ? 'flat' : 'tree');

export type StoredPrefs = {
  readonly onlyDirty: boolean;
  readonly hidden: readonly string[];
  readonly repoView: ListView;
  readonly fileView: ListView;
  readonly tab: Tab;
  readonly graphRemotes: boolean;
  readonly bookmarks: Bookmarks;
  readonly bookmarksChanged: boolean;
  readonly sort: Sorts;
  readonly paneR: number;
  readonly selected: string | undefined;
  readonly scroll: number | undefined;
  readonly closed: readonly string[];
};

export type ViewSettings = {
  readonly changesLayout: ChangesLayout;
  readonly clickOpens: boolean;
  readonly fileIcons: boolean;
};

export const parsePrefs = (raw: Readonly<Record<string, unknown>>): StoredPrefs => {
  const view = isRecord(raw.view) ? raw.view : {};
  const pane = raw.paneR;
  return {
    onlyDirty: raw.onlyDirty === true,
    hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((p): p is string => typeof p === 'string') : [],
    repoView: listView(raw.repoView),
    fileView: listView(raw.fileView),
    tab: TABS.find((tab) => tab === raw.tab) ?? 'changes',
    graphRemotes: raw.graphRemotes !== false,
    bookmarks: parseBookmarks(raw.bookmarks),
    bookmarksChanged: raw.bookmarksChanged === true,
    sort: parseSorts(raw.sort),
    paneR: typeof pane === 'number' && pane >= PANE_MIN && pane <= PANE_MAX ? pane : 0.55,
    selected: typeof view.selected === 'string' && view.selected ? view.selected : undefined,
    scroll: typeof view.scroll === 'number' ? view.scroll : undefined,
    closed: Array.isArray(view.closed) ? view.closed.filter((k): k is string => typeof k === 'string') : [],
  };
};

export const parseViewSettings = (raw: Readonly<Record<string, unknown>>): ViewSettings => {
  return {
    changesLayout: raw.changesLayout === 'split' ? 'split' : 'vscode',
    clickOpens: raw.changesClick === 'open',
    fileIcons: raw.fileIcons === 'material',
  };
};

export const usesTree = (tab: Tab): boolean => tab === 'explorer' || tab === 'bookmarks';
