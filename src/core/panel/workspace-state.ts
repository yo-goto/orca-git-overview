import type { Branch, ChangedFile, ChangeGroup, PrOutcome, RepoStatus, SkippedRepo } from '../../protocol/protocol';

import type { GraphData } from '../graph/state';
import type { Remote } from '../remote';
import { isRecord } from '../unknown';

import type { SearchMode, SearchTab, ListTab } from './listquery';
import { TABS, type Tab } from './prefs';
import type { RepoSearch } from './repos-pane';

/** Workspaces remembered at most; the one left longest ago is forgotten first. */
export const WORKSPACE_LIMIT = 50;

export type PaneScroll = { readonly scroll: number; readonly reposScroll: number };

/** What is stored of a workspace. */
export type WorkspaceView = PaneScroll & {
  readonly selected: string | undefined;
  readonly tab: Tab;
  readonly closed: readonly string[];
};

export type Scan = {
  readonly root: string;
  readonly source: string;
  readonly workspacePath: string;
  /** Absent when the active workspace is not recognized. */
  readonly workspaceId?: string | undefined;
  readonly blocked: string;
  readonly repos: readonly RepoStatus[];
  readonly skipped: readonly SkippedRepo[];
  readonly tookMs: number;
};

export type FileTree = {
  readonly paths: readonly string[];
  readonly dirs: readonly string[];
  readonly total: number;
};

/** What was read of the selected repo. */
export type PaneData = {
  readonly files: Remote<{ readonly files: readonly ChangedFile[]; readonly total: number }>;
  readonly tree: Remote<FileTree>;
  readonly branches: Remote<readonly Branch[]>;
  readonly pr: Remote<PrOutcome>;
};

/** What is kept of a workspace only while the panel lives. */
export type WorkspaceSession = {
  /** Shown at once when the workspace becomes active again, until it is read anew. */
  readonly cached?: { readonly scan: Scan; readonly pane: PaneData } | undefined;
  readonly query: Readonly<Record<ListTab, string>>;
  readonly repoSearch: RepoSearch;
  readonly searchMode: Readonly<Record<SearchTab, SearchMode>>;
  readonly searched: Readonly<Record<SearchTab, string | undefined>>;
  readonly allBookmarksQuery: string;
  readonly allBookmarksSearchMode: SearchMode;
  readonly searchedRepos: Readonly<Record<string, string>>;
  readonly selFile: { readonly path: string; readonly changeGroup: ChangeGroup } | undefined;
  readonly graph: GraphData | undefined;
};

export type WorkspaceState = { readonly view: WorkspaceView; readonly session?: WorkspaceSession };

/** By workspace id, the one left last at the end. */
export type Workspaces = ReadonlyMap<string, WorkspaceState>;

export const putWorkspace = (all: Workspaces, id: string, state: WorkspaceState): Workspaces =>
  new Map([...[...all].filter(([key]) => key !== id), [id, state] as const].slice(-WORKSPACE_LIMIT));

const offset = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export const parseWorkspaces = (raw: unknown): Workspaces =>
  (Array.isArray(raw) ? raw : []).reduce<Workspaces>((all, entry: unknown) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || entry.id === '') return all;
    const view: WorkspaceView = {
      selected: typeof entry.selected === 'string' && entry.selected !== '' ? entry.selected : undefined,
      tab: TABS.find((tab) => tab === entry.tab) ?? 'changes',
      scroll: offset(entry.scroll),
      reposScroll: offset(entry.reposScroll),
      closed: Array.isArray(entry.closed) ? entry.closed.filter((key): key is string => typeof key === 'string') : [],
    };
    return putWorkspace(all, entry.id, { view });
  }, new Map());

// A type alias, not an interface: it has to be assignable to the JSON value `orca.storage` takes.
type StoredWorkspace = {
  readonly id: string;
  readonly selected?: string;
  readonly tab: Tab;
  readonly scroll: number;
  readonly reposScroll: number;
  readonly closed: readonly string[];
};

export const storedWorkspaces = (all: Workspaces): readonly StoredWorkspace[] =>
  [...all].map(([id, { view }]) => {
    const { selected, closed, ...rest } = view;
    return { id, ...rest, closed, ...(selected === undefined ? {} : { selected }) };
  });
