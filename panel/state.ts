import { type Bookmarks } from '../shared/bookmarks';
import { latest } from './async';
import { type ChangesLayout } from '../shared/changes';
import { type GraphLayout } from '../shared/graph';
import { type GraphData } from '../shared/graphstate';
import { DEFAULT_SORTS, type ListTab } from '../shared/listquery';
import { makeT, type Lang, type Translate } from '../shared/i18n';
import { lastSegment } from '../shared/repotree';
import { type Tab } from '../shared/prefs';
import { LOADING, type Remote } from '../shared/remote';
import {
  type Branch,
  type ChangedFile,
  type FileCommit,
  type FileGroup,
  type RepoStatus,
  type SkippedRepo,
} from '../protocol/protocol';
import { errorMessage } from '../shared/unknown';

// Lingua e traduttore: si impostano all'avvio dal setting `language`.
export let lang: Lang = 'en';

export let t: Translate = makeT(lang);

export function setLang(next: Lang): void {
  lang = next;
  t = makeT(next);
}

export interface GraphState extends GraphData {
  layout: GraphLayout | null;
  layoutKey: string;
  /** SVG già costruito per `layout`: si riusa finché il layout non cambia. */
  svg: Node | null;
  /** Un ticket per caricamento: scarta le risposte di caricamenti superati. */
  ticket: ReturnType<typeof latest>;
}

export const GRAPH_PAGE = 300;

export interface FileTree {
  paths: readonly string[];
  dirs: readonly string[];
  total: number;
}

// ---- stato
export const S = {
  repos: [] as readonly RepoStatus[],
  root: '',
  source: '',
  workspacePath: '',
  blocked: '' as string,
  skipped: [] as readonly SkippedRepo[],
  tookMs: 0,
  failure: null as string | null,
  note: '',
  /** Percorsi dei repo con un fetch in corso (spinner sulla riga). */
  fetching: new Set<string>(),
  onlyDirty: false,
  hidden: new Set<string>(),
  showHidden: false,
  repoView: 'tree' as 'flat' | 'tree',
  tab: 'changes' as Tab,
  selected: null as string | null,
  files: LOADING as Remote<{ files: readonly ChangedFile[]; total: number }>,
  selFile: null as { path: string; group: FileGroup } | null,
  discard: null as { path: string; group: FileGroup } | null,
  discardDir: null as string | null,
  branches: LOADING as Remote<readonly Branch[]>,
  target: null as Branch | null,
  switchNote: null as { ok: boolean; message: string } | null,
  graph: null as null | GraphState,
  graphRemotes: true,
  tree: LOADING as Remote<FileTree>,
  fileView: 'tree' as 'flat' | 'tree',
  bookmarks: {} as Bookmarks,
  bookmarksChanged: false,
  sort: DEFAULT_SORTS,
  query: { changes: '', explorer: '', bookmarks: '' } as Record<ListTab, string>,
  changesLayout: 'vscode' as ChangesLayout,
  clickOpens: false,
  fileIcons: false,
  commitMsg: new Map<string, string>(),
  commitHeight: '',
  committing: false,
  hist: null as null | {
    file: string;
    commits: readonly FileCommit[];
    truncated: boolean;
    sel: string | null;
    note: string;
  },
  /** Altezze (px) della lista del grafo e del dettaglio commit, regolabili dal divisore e salvate. */
  /** Quota di altezza della lista commit nel grafo (il dettaglio prende il resto). */
  paneR: 0.55,
  restoreScroll: null as number | null,
  closed: new Set<string>(), // sezioni <details> cambiate dall'utente
};

export const msg = errorMessage;

export const changedFiles = (): readonly ChangedFile[] => (S.files.type === 'ready' ? S.files.value.files : []);

export const knownBranches = (): readonly Branch[] => (S.branches.type === 'ready' ? S.branches.value : []);

export const activeRepos = (): RepoStatus[] => S.repos.filter((r) => !S.hidden.has(r.path));

export const selectedRepo = (): RepoStatus | null => S.repos.find((r) => r.path === S.selected) ?? null;

/** Nome della cartella-gruppo mostrata (ultimo segmento di `root`). */
export const groupName = (): string => lastSegment(S.root);

let renderer = (): void => {};
export const render = (): void => renderer();
export function setRenderer(next: () => void): void {
  renderer = next;
}
