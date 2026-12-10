// Pannello HTML (DOM) di Git Overview: repo, modifiche con diff affiancato, branch, storico.
import { bookmarkViews, toggleRepoBookmark, type Bookmarks } from '../shared/bookmarks';
import { coalesce, latest, pool } from '../shared/async';
import {
  changeSections,
  hasHistory,
  keepSelected,
  opensFile,
  sameFile,
  stageRequest,
  stageable,
  type ChangesLayout,
} from '../shared/changes';
import { agentRef, explorerFiles, folderCodes, type ExplorerFile } from '../shared/explorer';
import { allFiles, buildTree, childDirs, subtree, type TreeNode } from '../shared/filetree';
import { fileIconName, folderIconName } from '../shared/fileicon';
import { DARK, LIGHT, SVG } from '../shared/fileicon-data';
import { graphRows, layoutGraph, renderGraphSvg, splitMessage, type GraphLayout } from '../shared/graph';
import { dateLocale, makeT, resolveLang, type Key, type Lang, type Translate } from '../shared/i18n';
import {
  emptyReason,
  groupRepos,
  lastSegment,
  leafName,
  losesSelection,
  repoState,
  repoTree,
  shownRepos,
  type RepoGroup,
} from '../shared/repotree';
import { dragPane, menuPosition, stepPane, themeOf, tipPosition } from '../shared/place';
import { parsePrefs, parseViewSettings, usesTree, type Tab } from '../shared/prefs';
import {
  agentChoice,
  bulkTip,
  canCommit,
  isCommitShortcut,
  openFailureKey,
  repoCounts,
  sourceText,
  summaryChips,
} from '../shared/present';
import { branchGroups, dirtyCount, fetchReport, summarize } from '../shared/summary';
import type {
  AgentTarget,
  Branch,
  ChangedFile,
  FileCommit,
  FileEntry,
  FetchResult,
  FileGroup,
  GraphCommit,
  RepoStatus,
  SkippedRepo,
} from '../src/protocol';

type Requests = import('orca').PluginRequests;
type ReqInput<K extends keyof Requests> = Requests[K] extends { input: infer I } ? I : void;
type ReqOutput<K extends keyof Requests> = Requests[K] extends { output: infer O } ? O : never;

const req = <K extends keyof Requests>(name: K, input?: ReqInput<K>, timeoutMs?: number): Promise<ReqOutput<K>> =>
  (
    orca.plugin as {
      request(name: string, input?: unknown, opts?: { timeoutMs?: number }): Promise<any>;
    }
  ).request(name, input, timeoutMs ? { timeoutMs } : undefined);

// Lingua e traduttore: si impostano all'avvio dal setting `language`.
let lang: Lang = 'en';
let t: Translate = makeT(lang);

interface GraphState {
  commits: GraphCommit[];
  head: string | null;
  hasMore: boolean;
  loading: boolean;
  limit: number;
  branch: string;
  layout: GraphLayout | null;
  layoutKey: string;
  /** SVG già costruito per `layout`: si riusa finché il layout non cambia. */
  svg: Node | null;
  sel: string | null;
  detail: { body: string; files: FileEntry[] } | null;
  fileSel: FileEntry | null;
  note: string;
  /** Un ticket per caricamento: scarta le risposte di caricamenti superati. */
  ticket: ReturnType<typeof latest>;
}

const GRAPH_PAGE = 300;
const MIN_PANE = 80;
const GRAPH_MAX_WIDTH = 120;
const GRAPH_ROW = 24;

// ---- stato
const S = {
  repos: [] as RepoStatus[],
  root: '',
  source: '',
  workspacePath: '',
  blocked: '' as string,
  skipped: [] as SkippedRepo[],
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
  files: [] as ChangedFile[],
  filesTotal: 0,
  filesLoading: false,
  selFile: null as { path: string; group: FileGroup } | null,
  branches: [] as Branch[],
  target: null as Branch | null,
  switchNote: null as { ok: boolean; message: string } | null,
  graph: null as null | GraphState,
  graphRemotes: true,
  tree: null as null | { paths: string[]; total: number },
  fileView: 'tree' as 'flat' | 'tree',
  bookmarks: {} as Bookmarks,
  bookmarksChanged: false,
  changesLayout: 'vscode' as ChangesLayout,
  clickOpens: false,
  fileIcons: false,
  commitMsg: new Map<string, string>(),
  commitHeight: '',
  committing: false,
  hist: null as null | {
    file: string;
    commits: FileCommit[];
    truncated: boolean;
    sel: string | null;
    note: string;
  },
  /** Altezze (px) della lista del grafo e del dettaglio commit, regolabili dal divisore e salvate. */
  /** Quota di altezza della lista commit nel grafo (il dettaglio prende il resto). */
  paneR: 0.55,
  closed: new Set<string>(), // sezioni <details> cambiate dall'utente
};

const msg = (e: unknown): string => String((e as Error)?.message ?? e);

const SKIP_KEYS: Record<SkippedRepo['reason'], Key> = {
  'outside-trusted': 'skipOutsideTrusted',
  'bad-git': 'skipBadGit',
  'gitdir-outside': 'skipGitdirOutside',
  'risky-config': 'skipRiskyConfig',
  'config-error': 'skipConfigError',
};

/** Nome della cartella-gruppo mostrata (ultimo segmento di `root`). */
const groupName = (): string => lastSegment(S.root);
const activeRepos = (): RepoStatus[] => S.repos.filter((r) => !S.hidden.has(r.path));
const selectedRepo = (): RepoStatus | null => S.repos.find((r) => r.path === S.selected) ?? null;

// ---- DOM helper
type Child = Node | string | null | false | undefined;
const NATIVE_INTERACTIVE = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else if (typeof v === 'string' || typeof v === 'number') el.setAttribute(k, String(v));
  }
  // Righe e voci cliccabili (div/span): focus da tastiera e attivazione con Invio/Spazio.
  if (typeof props.onclick === 'function' && !NATIVE_INTERACTIVE.has(tag)) {
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent;
      // Solo se il focus è sull'elemento stesso: un pulsante interno gestisce i propri tasti.
      if (ev.target !== el || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault();
      el.click();
    });
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const btn = (label: string, onclick: () => void, cls = '', title?: string) =>
  h('button', { class: 'btn ' + cls, onclick, title }, label);

// Icone (tratti stile Lucide, ISC): un solo <path> per icona, costanti fidate.
const ICONS = {
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  external: 'M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  tree: 'M3 3h6v5H3zM6 8v10M6 12h7M6 18h7M15 10h6v4h-6zM15 16h6v4h-6z',
  close: 'M18 6L6 18M6 6l12 12',
  split: 'M3 5h7v14H3zM14 5h7v14h-7z',
  diff: 'M12 3v14M5 10h14M5 21h14',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  folder: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  eyeOff: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM3 3l18 18',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  filter: 'M22 3H2l8 9.46V19l4 2v-8.54z',
  branch: 'M6 3v12M18 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM18 9a9 9 0 0 1-9 9',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
} as const;

function svgIcon(name: keyof typeof ICONS, cls: string): HTMLElement {
  const el = h('span', { class: cls });
  el.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;
  return el;
}

/** Pulsante solo icona: il testo vive nel tooltip (`title`) e in `aria-label`. */
function iconBtn(name: keyof typeof ICONS, title: string, onclick: () => void, active = false): HTMLElement {
  const b = h('button', {
    class: 'btn ico-btn' + (active ? ' primary' : ''),
    title,
    'aria-label': title,
    onclick,
  });
  b.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;
  return b;
}

// ---- azioni
const refresh = coalesce(() => refreshOnce());

async function refreshOnce(): Promise<void> {
  try {
    const a = await req('repos.list');
    // Gruppo diverso (cambio workspace): note e fetch del gruppo precedente non valgono più.
    if (S.root && S.root !== a.root) S.note = '';
    S.repos = a.repos;
    S.root = a.root;
    S.source = a.source;
    S.workspacePath = a.workspacePath;
    S.blocked = a.blocked;
    S.skipped = a.skipped;
    S.tookMs = a.tookMs;
    S.failure = null;
    if (S.selected && !S.repos.some((r) => r.path === S.selected)) resetDetail(null);
    else if (S.selected) {
      void loadFiles(S.selected);
      if (S.tab === 'graph' && S.graph) void loadGraph(S.selected, S.graph.limit);
      if (usesTree(S.tab)) void loadTree(S.selected);
    }
  } catch (e) {
    S.failure = msg(e);
  }
  render();
}

function resetDetail(path: string | null): void {
  S.selected = path;
  S.files = [];
  S.filesTotal = 0;
  S.selFile = null;
  S.branches = [];
  S.target = null;
  S.switchNote = null;
  S.graph = null;
  S.tree = null;
  S.hist = null;
}

const filesTicket = latest();

async function loadFiles(path: string): Promise<void> {
  const current = filesTicket();
  S.filesLoading = true;
  render();
  try {
    const a = await req('repo.files', { path });
    if (S.selected === path && current()) {
      S.files = a.files;
      S.filesTotal = a.total;
      S.selFile = keepSelected(S.selFile, a.files);
    }
  } catch (e) {
    S.failure = msg(e);
  }
  if (current()) S.filesLoading = false;
  render();
}

const treeTicket = latest();

async function loadTree(path: string): Promise<void> {
  const current = treeTicket();
  try {
    const a = await req('repo.tree', { path });
    if (S.selected === path && current()) S.tree = a;
  } catch (e) {
    S.failure = msg(e);
  }
  render();
}

/** Salva repo selezionato, scroll e sezioni chiuse: il pannello viene ricreato al cambio tab di Orca. */
let saveTimer: number | undefined;
function saveView(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void orca.storage.set('view', {
      selected: S.selected,
      scroll: app.scrollTop,
      closed: [...S.closed],
    });
  }, 250);
}

async function select(path: string): Promise<void> {
  resetDetail(path);
  saveView();
  render();
  void loadFiles(path);
  if (S.tab === 'graph') void loadGraph(path);
  if (usesTree(S.tab)) void loadTree(path);
  try {
    const b = await req('repo.branches', { path });
    if (S.selected === path) S.branches = b.branches;
  } catch (e) {
    S.failure = msg(e);
  }
  render();
}

/** Carica (o ricarica) il grafo; `limit` commit dalla cima. Mantiene la selezione se il commit c'è ancora. */
async function loadGraph(path: string, limit = GRAPH_PAGE, branch = S.graph?.branch ?? ''): Promise<void> {
  // Un solo oggetto per repo: le risposte in volo di selectCommit confrontano l'identità di S.graph.
  const G: GraphState = S.graph ?? {
    commits: [],
    head: null,
    hasMore: false,
    loading: true,
    limit,
    branch,
    layout: null,
    layoutKey: '',
    svg: null,
    sel: null,
    detail: null,
    fileSel: null,
    note: '',
    ticket: latest(),
  };
  G.loading = true;
  G.limit = limit;
  G.branch = branch;
  if (!G.sel) G.note = '';
  const current = G.ticket();
  S.graph = G;
  render();
  try {
    const a = await req('repo.graph', {
      path,
      limit,
      remotes: S.graphRemotes,
      ...(branch ? { branch } : {}),
    });
    if (S.graph !== G || !current()) return;
    G.commits = a.commits;
    G.head = a.head;
    G.hasMore = a.hasMore;
    if (G.sel && !a.commits.some((c: GraphCommit) => c.hash === G.sel)) {
      G.sel = null;
      G.detail = null;
      G.fileSel = null;
    }
  } catch (e) {
    if (S.graph === G && current()) G.note = t('graphErr', { msg: msg(e) });
  }
  if (current()) G.loading = false;
  render();
}

async function selectCommit(repoPath: string, c: GraphCommit): Promise<void> {
  const G = S.graph;
  if (!G) return;
  G.sel = c.hash;
  G.detail = null;
  G.fileSel = null;
  G.note = t('loadingCommit');
  render();
  try {
    const a = await req('commit.detail', { path: repoPath, hash: c.hash });
    if (S.graph === G && G.sel === c.hash) {
      G.detail = a;
      G.note = '';
    }
  } catch (e) {
    if (S.graph === G && G.sel === c.hash) G.note = t('commitErr', { msg: msg(e) });
  }
  render();
}

/** Apre il diff nel tab centrale del workspace, titolato `<nome-file>.gitdiff` (riusato per lo stesso nome). */
async function previewDiff(
  repo: RepoStatus,
  input: { file: string; group: FileGroup; hash?: string; origFile?: string },
): Promise<void> {
  render();
  const r = await call(t('lblDiff'), 'file.diff.open', {
    path: repo.path,
    engine: 'plugin',
    ...input,
  });
  if (r && !r.opened) {
    S.note = t(openFailureKey(r.reason), { path: repo.path });
    render();
  }
}

function showGraphFile(repo: RepoStatus, f: FileEntry): void {
  const G = S.graph;
  if (!G?.sel) return;
  G.fileSel = f;
  void previewDiff(repo, {
    file: f.path,
    group: 'unstaged',
    hash: G.sel,
    ...(f.origPath ? { origFile: f.origPath } : {}),
  });
}

function showDiff(repo: RepoStatus, f: ChangedFile): void {
  S.selFile = { path: f.path, group: f.group };
  if (S.hist?.file !== f.path) S.hist = null;
  void previewDiff(repo, { file: f.path, group: f.group });
}

async function loadHistory(repoPath: string, file: string): Promise<void> {
  S.hist = { file, commits: [], truncated: false, sel: null, note: t('loadingHistory') };
  render();
  try {
    const a = await req('file.log', { path: repoPath, file });
    if (S.hist?.file !== file) return;
    S.hist.commits = a.commits;
    S.hist.truncated = a.truncated;
    S.hist.note = a.commits.length ? '' : t('noFileCommits');
  } catch (e) {
    if (S.hist?.file === file) S.hist.note = t('historyErr', { msg: msg(e) });
  }
  render();
}

function showCommitDiff(repo: RepoStatus, c: FileCommit): void {
  if (S.hist) S.hist.sel = c.hash;
  void previewDiff(repo, { file: c.path, group: 'unstaged', hash: c.hash });
}

async function call<K extends keyof Requests>(
  label: string,
  name: K,
  input: ReqInput<K>,
  timeoutMs?: number,
): Promise<ReqOutput<K> | null> {
  try {
    return await req(name, input, timeoutMs);
  } catch (e) {
    S.note = `${label}: ${msg(e)}`;
    render();
    return null;
  }
}

async function openDiff(repo: RepoStatus, f: ChangedFile, engine: 'native' | 'plugin'): Promise<void> {
  const r = await call(t('lblDiff'), 'file.diff.open', {
    path: repo.path,
    file: f.path,
    group: f.group,
    engine,
  });
  if (r) {
    S.note = r.opened ? '' : t(openFailureKey(r.reason), { path: repo.path });
    render();
  }
}

async function openFile(repo: RepoStatus, f: { path: string }): Promise<void> {
  const r = await call(t('lblOpenFile'), 'file.open', {
    repoPath: repo.path,
    file: f.path,
  });
  if (r) {
    S.note = r.opened ? '' : t('reasonNoWorkspace', { path: repo.path });
    render();
  }
}

async function revealFile(repo: RepoStatus, f: { path: string }): Promise<void> {
  const r = await call(t('lblReveal'), 'file.reveal', {
    repoPath: repo.path,
    file: f.path,
  });
  if (r) {
    S.note = r.opened ? '' : t('reasonNoWorkspace', { path: repo.path });
    render();
  }
}

async function sendToAgent(repo: RepoStatus, f: { path: string }, anchor: HTMLElement): Promise<void> {
  const r = await call(t('lblSendToAgent'), 'agents.targets', undefined);
  if (!r) return;
  const choice = agentChoice(r);
  if (choice.kind === 'send') return sendPath(repo, f, choice.terminalId);
  if (choice.kind === 'menu') return showAgentMenu(anchor, r.agents, (a) => void sendPath(repo, f, a.terminalId));
  S.note = t(choice.key);
  render();
}

async function sendPath(repo: RepoStatus, f: { path: string }, terminalId: string): Promise<void> {
  const r = await call(t('lblSendToAgent'), 'file.sendToAgent', { repoPath: repo.path, file: f.path, terminalId });
  if (r) {
    S.note = r.accepted ? '' : t('agentRejected');
    render();
  }
}

let closeMenu: (() => void) | null = null;

function showAgentMenu(anchor: HTMLElement, agents: AgentTarget[], pick: (a: AgentTarget) => void): void {
  closeMenu?.();
  const close = (): void => {
    menu.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', close);
    closeMenu = null;
  };
  const outside = (e: Event): void => {
    if (!menu.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
    anchor.focus();
  };
  const menu = h(
    'div',
    { class: 'menu', role: 'menu', 'aria-label': t('pickAgent') },
    h('div', { class: 'menu-head' }, t('pickAgent')),
    ...agents.map((a) =>
      h(
        'button',
        {
          class: 'menu-item',
          role: 'menuitem',
          onclick: () => {
            close();
            pick(a);
          },
        },
        h('span', { class: 'menu-label' }, a.title || a.agent || a.terminalId),
        a.title && a.agent && h('span', { class: 'desc' }, a.agent),
      ),
    ),
  );
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: hgt } = menu;
  const at = menuPosition(r, { width: w, height: hgt }, { width: innerWidth, height: innerHeight });
  menu.style.left = `${at.left}px`;
  menu.style.top = `${at.top}px`;
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', close);
  closeMenu = close;
  menu.querySelector('button')?.focus();
}

async function openRepo(repo: RepoStatus): Promise<void> {
  const r = await call(t('lblOpenWorkspace'), 'repo.open', { path: repo.path });
  if (r) {
    S.note = r.opened ? '' : t('reasonNoWorkspace', { path: repo.path });
    render();
  }
}

/** Fetch contemporanei (come la coda del worker) e tetto per singolo repo: il timer parte solo a fetch avviato. */
const FETCH_PARALLEL = 3;
const NOTE_OK_MS = 8_000;
const FETCH_TIMEOUT_MS = 130_000;

async function fetchAll(): Promise<void> {
  if (S.fetching.size) return;
  const repos = activeRepos();
  const t0 = Date.now();
  const results: FetchResult[] = [];
  S.note = t('fetchRunning');
  S.fetching = new Set();
  render();
  const fetchOne = async (r: RepoStatus): Promise<void> => {
    S.fetching.add(r.path);
    render();
    try {
      const o = await req('repo.fetch', { path: r.path }, FETCH_TIMEOUT_MS);
      results.push({ name: r.name, error: o.error });
    } catch (e) {
      results.push({ name: r.name, error: msg(e) });
    } finally {
      S.fetching.delete(r.path);
      render();
    }
  };
  try {
    await pool(repos, FETCH_PARALLEL, fetchOne);
    const report = fetchReport(results, Date.now() - t0, t);
    S.note = report;
    // Esito tutto ok: sparisce da solo; con errori resta finché non si clicca.
    if (!results.some((x) => x.error)) {
      setTimeout(() => {
        if (S.note === report) {
          S.note = '';
          render();
        }
      }, NOTE_OK_MS);
    }
  } catch (e) {
    S.note = `Fetch: ${msg(e)}`;
  } finally {
    S.fetching = new Set();
  }
  await refresh();
}

async function doSwitch(repo: RepoStatus, b: Branch): Promise<void> {
  S.switchNote = { ok: true, message: t('switchRunning') };
  render();
  const r = await call('Switch', 'repo.switch', {
    path: repo.path,
    branch: b.name,
    remote: b.remote,
  });
  if (!r) return;
  S.switchNote = r;
  if (r.ok) {
    S.target = null;
    await refresh();
    await select(repo.path);
    S.switchNote = r; // select() riparte da zero e azzera la nota
  }
  render();
}

// ---- viste
const pill = (label: string, cls: string, title: string): HTMLElement =>
  h('span', { class: `pill ${cls}`, title }, label);

/** Contatori delle modifiche del repo come pillole (S = staged, M = modificati, ? = non tracciati, ! = conflitti). */
const repoPills = (r: RepoStatus): HTMLElement[] => repoCounts(r).map((c) => pill(c.label, c.cls, t(c.title)));

/** Sezione richiudibile; `S.closed` ricorda le scelte dell'utente tra un render e l'altro. */
function section(
  key: string,
  title: Child,
  content: Node | (() => Node),
  openByDefault = true,
  count?: number,
  extra: Child[] = [],
): HTMLElement {
  const toggled = S.closed.has(key);
  const d = h(
    'details',
    { open: openByDefault !== toggled },
    h(
      'summary',
      {},
      h('span', { class: 'stitle' }, title),
      ...extra,
      count !== undefined && h('span', { class: 'cnt' }, String(count)),
    ),
  );
  const fill = (): void => {
    if (d.open && d.childNodes.length === 1) d.append(typeof content === 'function' ? content() : content);
  };
  fill();
  d.addEventListener('toggle', () => {
    fill();
    if (d.open !== openByDefault) S.closed.add(key);
    else S.closed.delete(key);
    saveView();
  });
  return d;
}

function setHidden(paths: string[], hide: boolean): void {
  for (const p of paths) {
    if (hide) S.hidden.add(p);
    else S.hidden.delete(p);
  }
  void orca.storage.set('hidden', [...S.hidden]);
  if (losesSelection(S.selected, S.hidden, S.showHidden)) {
    resetDetail(null);
    saveView();
  }
  render();
}

function rowBtn(
  name: keyof typeof ICONS,
  title: string,
  onclick: () => void,
  cls: string,
  active = false,
): HTMLElement {
  const b = iconBtn(name, title, onclick, active);
  b.classList.add('row-btn', cls);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
  });
  b.addEventListener('keydown', (e) => e.stopPropagation());
  return b;
}

const hideBtn = (paths: string[], hidden: boolean, title: string): HTMLElement =>
  rowBtn(hidden ? 'eye' : 'eyeOff', title, () => setHidden(paths, !hidden), 'hide-btn');

function dirSection(...args: Parameters<typeof section>): HTMLElement {
  const d = section(...args);
  d.classList.add('dir');
  return d;
}

function repoRow(r: RepoStatus, tree = false): HTMLElement {
  const state = repoState(r);
  const hidden = S.hidden.has(r.path);
  const arrows =
    !r.error &&
    r.ahead + r.behind > 0 &&
    h('span', { class: 'arrows', title: r.upstream ?? '' }, `↑${r.ahead} ↓${r.behind}`);
  return h(
    'div',
    {
      class: 'item repo' + (r.path === S.selected ? ' cur' : '') + (hidden ? ' hidden' : ''),
      onclick: () => void select(r.path),
    },
    h(
      'div',
      { class: 'title frow' },
      S.fetching.has(r.path)
        ? h('span', { class: 'spin', title: t('fetchRunning') })
        : h('span', { class: `dot d-${state}` }),
      h('span', { class: 'fname', title: tree ? r.name : false }, tree ? leafName(r) : r.name),
      arrows,
      hideBtn([r.path], hidden, t(hidden ? 'tipUnhideRepo' : 'tipHideRepo')),
    ),
    r.error
      ? h('div', { class: 'desc err-text' }, t('errorPrefix', { msg: r.error.split('\n')[0] }))
      : h(
          'div',
          { class: 'desc frow' },
          h(
            'span',
            { class: 'mono branch', title: r.detached ? t('detached') : r.branch },
            r.detached ? t('detached') : r.branch,
          ),
          ...repoPills(r),
          !r.upstream && !r.detached && h('span', { class: 'dim' }, t('noUpstream')),
          r.stash > 0 && h('span', { class: 'dim' }, `stash ${r.stash}`),
        ),
  );
}

function repoGroupNodes(g: RepoGroup): Node[] {
  const out: Node[] = [];
  for (const sub of g.groups) {
    const all = groupRepos(sub);
    const paths = all.map((r) => r.path);
    const allHidden = paths.every((p) => S.hidden.has(p));
    const dirty = all.filter((r) => !S.hidden.has(r.path) && dirtyCount(r) > 0).length;
    const vars = { n: paths.length, group: sub.path };
    out.push(
      dirSection('r:' + sub.path, sub.name, h('div', { class: 'tree' }, ...repoGroupNodes(sub)), true, all.length, [
        dirty > 0 && pill(String(dirty), 'p-warn', t('sumDirty', { n: dirty })),
        hideBtn(paths, allHidden, t(allHidden ? 'tipUnhideGroup' : 'tipHideGroup', vars)),
      ]),
    );
  }
  out.push(...g.repos.map((r) => repoRow(r, true)));
  return out;
}

function viewRepos(): HTMLElement {
  const shown = shownRepos(S.repos, S);
  if (shown.length === 0)
    return h(
      'div',
      { class: 'muted' },
      t(emptyReason(S), { root: S.root }),
      S.blocked && S.root && h('div', {}, trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) }))),
    );
  return h(
    'div',
    { class: 'list repos' },
    ...(S.repoView === 'tree' ? repoGroupNodes(repoTree(shown)) : shown.map((r) => repoRow(r))),
  );
}

function setRepoView(v: 'flat' | 'tree'): void {
  S.repoView = v;
  void orca.storage.set('repoView', v);
  render();
}

/** Barra di riepilogo del gruppo: quanti repo, quanti da guardare. */
function viewSummary(): HTMLElement {
  const repos = activeRepos();
  const s = summarize(repos);
  const chips = summaryChips(s).map((c) =>
    h(
      'span',
      {
        class: c.cls ? `chip ${c.cls}` : 'chip',
        title:
          c.key === 'sumBranches' &&
          branchGroups(repos)
            .map((g) => `${g.detached ? t('detached') : g.branch}: ${g.repos.join(', ')}`)
            .join('\n'),
      },
      t(c.key, { n: c.n }),
    ),
  );
  return h(
    'div',
    {
      class: 'chips',
      title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
    },
    ...chips,
  );
}

function toggleHistory(repo: RepoStatus, f: ChangedFile): void {
  if (S.hist?.file === f.path && isSelFile(f)) {
    S.hist = null;
    render();
    return;
  }
  S.selFile = { path: f.path, group: f.group };
  void loadHistory(repo.path, f.path);
}

const isSelFile = (f: ChangedFile): boolean => sameFile(S.selFile, f);

async function trustDir(path: string): Promise<void> {
  const r = await call(t('lblTrust'), 'trust.add', { path });
  if (r?.error) S.note = `${t('lblTrust')}: ${r.error}`;
  await refresh();
}

function trustBtn(path: string, label: string): HTMLElement {
  return h(
    'button',
    { class: 'btn trust-btn', title: t('tipTrust', { path }), onclick: () => void trustDir(path) },
    label,
  );
}

async function stageFiles(repo: RepoStatus, list: ChangedFile[]): Promise<void> {
  const { op, files } = stageRequest(list);
  const r = await call(t('lblStage'), 'file.stage', { path: repo.path, files, op });
  if (r?.error) S.note = `${t('lblStage')}: ${r.error}`;
  await refresh();
}

function bulkStageBtn(repo: RepoStatus, files: ChangedFile[], scope: 'folder' | 'all'): Child {
  const list = stageable(files);
  if (list.length === 0) return false;
  const unstage = list[0].group === 'staged';
  const tip = bulkTip(unstage, scope);
  return rowBtn(unstage ? 'minus' : 'plus', t(tip), () => void stageFiles(repo, list), 'sum-btn');
}

function clickChanged(repo: RepoStatus, f: ChangedFile): void {
  if (opensFile(f, S.clickOpens)) void openFile(repo, f);
  else showDiff(repo, f);
}

function fileActions(repo: RepoStatus, f: ChangedFile): Child[] {
  const histOpen = S.hist?.file === f.path && isSelFile(f);
  return [
    rowBtn('split', t('tipNativeDiff'), () => void openDiff(repo, f, 'native'), 'act-btn'),
    opensFile(f, S.clickOpens)
      ? rowBtn('diff', t('tipShowDiff'), () => showDiff(repo, f), 'act-btn')
      : rowBtn('file', t('tipOpenFile'), () => void openFile(repo, f), 'act-btn'),
    hasHistory(f) && rowBtn('history', t('tipHistory'), () => toggleHistory(repo, f), 'act-btn', histOpen),
    f.group !== 'conflict' &&
      (f.group === 'staged'
        ? rowBtn('minus', t('tipUnstage'), () => void stageFiles(repo, [f]), 'act-btn')
        : rowBtn('plus', t('tipStage'), () => void stageFiles(repo, [f]), 'act-btn')),
  ];
}

function viewHistory(repo: RepoStatus, f: ChangedFile): HTMLElement | null {
  const H = S.hist;
  if (!H || H.file !== f.path || !isSelFile(f)) return null;
  const box = h('div', { class: 'diffbox inline-hist' });
  box.append(
    h(
      'div',
      { class: 'row between' },
      h('b', { class: 'trunc' }, t('historyOf', { file: f.path })),
      iconBtn('close', t('tipCloseHistory'), () => {
        S.hist = null;
        render();
      }),
    ),
  );
  if (H.note) box.append(h('div', { class: 'muted' }, H.note));
  if (H.commits.length) {
    box.append(
      h(
        'div',
        { class: 'list histlist' },
        ...H.commits.map((c) =>
          h(
            'div',
            {
              class: 'item' + (c.hash === H.sel ? ' cur' : ''),
              onclick: () => showCommitDiff(repo, c),
            },
            h('div', { class: 'title' }, c.subject),
            h(
              'div',
              { class: 'desc' },
              `${c.hash} · ${c.author} · ${fmtDate(c.at)}` + (c.path !== f.path ? ` · ${c.path}` : ''),
            ),
          ),
        ),
      ),
    );
    if (H.truncated) box.append(h('div', { class: 'muted' }, t('first200')));
  }
  return box;
}

async function doCommit(repo: RepoStatus): Promise<void> {
  const message = S.commitMsg.get(repo.path) ?? '';
  if (!message.trim()) {
    S.note = t('commitEmpty');
    render();
    return;
  }
  S.committing = true;
  render();
  const r = await call(t('lblCommit'), 'repo.commit', { path: repo.path, message }, 130_000);
  S.committing = false;
  if (r?.error) S.note = `${t('lblCommit')}: ${r.error}`;
  else if (r) S.commitMsg.delete(repo.path);
  await refresh();
}

function viewCommitBox(repo: RepoStatus): HTMLElement {
  const nothing = repo.staged === 0;
  const box = h('textarea', {
    id: 'commit-msg',
    class: 'commit-msg',
    rows: 2,
    placeholder: t('commitPlaceholder'),
    disabled: S.committing,
    oninput: (e: Event) => S.commitMsg.set(repo.path, (e.target as HTMLTextAreaElement).value),
    onkeydown: (e: KeyboardEvent) => {
      if (!isCommitShortcut(e)) return;
      e.preventDefault();
      if (canCommit(repo.staged, S.committing)) void doCommit(repo);
    },
  });
  box.value = S.commitMsg.get(repo.path) ?? '';
  const prev = document.getElementById('commit-msg');
  if (prev?.style.height) S.commitHeight = prev.style.height;
  box.style.height = S.commitHeight;
  return h(
    'div',
    { class: 'stack commit-box' },
    box,
    h(
      'button',
      {
        class: 'btn primary',
        disabled: !canCommit(repo.staged, S.committing),
        title: nothing ? t('tipCommitNothing') : undefined,
        onclick: () => void doCommit(repo),
      },
      S.committing ? t('commitRunning') : t('lblCommit'),
    ),
  );
}

function viewChanges(repo: RepoStatus): HTMLElement {
  const root = h('div', { class: 'stack' }, viewCommitBox(repo));
  if (S.filesLoading && S.files.length === 0) root.append(h('div', { class: 'muted' }, t('loading')));
  else if (S.files.length === 0) root.append(h('div', { class: 'muted' }, t('noChanges')));
  else
    root.append(h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: S.files.length })), fileViewToggle()));
  for (const { key, title, items } of changeSections(S.files, S.changesLayout)) {
    root.append(
      section(
        'g:' + key,
        t(title),
        fileList(
          items,
          `${repo.path}:${key}`,
          isSelFile,
          (f) => clickChanged(repo, f),
          (f) => fileActions(repo, f),
          (f) => viewHistory(repo, f),
          (files) => [bulkStageBtn(repo, files, 'folder')],
        ),
        true,
        items.length,
        [bulkStageBtn(repo, items, 'all')],
      ),
    );
  }
  if (S.filesTotal > S.files.length)
    root.append(h('div', { class: 'muted' }, t('filesCapped', { n: S.files.length, total: S.filesTotal })));
  return root;
}

function branchItem(b: Branch): HTMLElement {
  const tg = S.target;
  const cur = b.current || (!!tg && tg.name === b.name && tg.remote === b.remote);
  return h(
    'div',
    {
      class: 'item' + (cur ? ' cur' : ''),
      onclick: () => {
        S.target = b.current ? null : b;
        render();
      },
    },
    h('div', { class: 'title' }, b.name),
    h('div', { class: 'desc' }, [b.current ? t('current') : '', b.track].filter(Boolean).join(' · ')),
  );
}

function viewBranches(repo: RepoStatus): HTMLElement {
  const local = S.branches.filter((b) => !b.remote);
  const remote = S.branches.filter((b) => b.remote);
  const tg = S.target;
  return h(
    'div',
    { class: 'stack' },
    S.switchNote && h('div', { class: 'note ' + (S.switchNote.ok ? 'ok' : 'err') }, S.switchNote.message),
    tg &&
      h(
        'div',
        { class: 'row between confirm' },
        h('span', {}, t('switchTo', { name: tg.name })),
        h(
          'span',
          { class: 'row' },
          btn('Switch', () => void doSwitch(repo, tg), 'primary'),
          btn(t('cancel'), () => {
            S.target = null;
            render();
          }),
        ),
      ),
    section('b:local', t('localBranches'), h('div', { class: 'list' }, ...local.map(branchItem)), true, local.length),
    section(
      'b:remote',
      t('remoteBranches'),
      h('div', { class: 'list' }, ...remote.map(branchItem)),
      false,
      remote.length,
    ),
    h('div', { class: 'muted' }, t('remotesHint')),
  );
}

let dateFmt: { lang: string; f: Intl.DateTimeFormat } | null = null;
const fmtDate = (ms: number): string => {
  // Un solo formatter per lingua: costruirlo a ogni riga costa centinaia di ms su 5000 commit.
  if (!dateFmt || dateFmt.lang !== lang)
    dateFmt = {
      lang,
      f: new Intl.DateTimeFormat(dateLocale(lang), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  return dateFmt.f.format(new Date(ms));
};

function refChip(r: GraphCommit['refs'][number]): HTMLElement {
  return h('span', { class: `ref ${r.kind}` + (r.current ? ' cur' : ''), title: r.name }, r.name);
}

function viewGraph(repo: RepoStatus): HTMLElement {
  const G = S.graph;
  const root = h('div', { class: 'stack gfill' });
  if (!G) {
    root.append(h('div', { class: 'muted' }, t('loading')));
    return root;
  }
  const locals = S.branches.filter((b) => !b.remote);
  root.append(
    h(
      'div',
      { class: 'row between' },
      h(
        'span',
        { class: 'row' },
        h(
          'span',
          { class: 'select' },
          h(
            'select',
            {
              class: 'btn',
              title: t('tipBranchSel'),
              onchange: (e: Event) => void loadGraph(repo.path, G.limit, (e.target as HTMLSelectElement).value),
            },
            h('option', { value: '', selected: !G.branch }, t('allBranches')),
            ...locals.map((b) => h('option', { value: b.name, selected: G.branch === b.name }, b.name)),
          ),
        ),
        h(
          'label',
          { class: 'row' },
          h('input', {
            type: 'checkbox',
            checked: S.graphRemotes,
            onchange: (e: Event) => {
              S.graphRemotes = (e.target as HTMLInputElement).checked;
              void orca.storage.set('graphRemotes', S.graphRemotes);
              void loadGraph(repo.path, G.limit);
            },
          }),
          t('remotesLabel'),
        ),
      ),
      G.loading && h('span', { class: 'muted' }, t('loading')),
    ),
  );
  if (G.note && !G.sel) root.append(h('div', { class: 'note warn' }, G.note));

  const {
    rows,
    uncommitted: dirty,
    key,
  } = graphRows(G.commits, G.head, { branch: G.branch, dirty: dirtyCount(repo) > 0 });
  if (G.layoutKey !== key || !G.layout) {
    G.layout = layoutGraph(rows, G.head);
    G.layoutKey = key;
    G.svg = renderGraphSvg(G.layout) as unknown as Node;
  }
  const gw = Math.min(G.layout.width, GRAPH_MAX_WIDTH);

  const svgBox = h(
    'div',
    { class: 'gsvg', style: `width:${gw}px;height:${G.layout.height}px` },
    G.svg ?? (renderGraphSvg(G.layout) as unknown as Node),
  );
  const line = (children: Child[], cls: string, onclick: () => void, title: string) =>
    h(
      'div',
      {
        class: 'grow ' + cls,
        style: `height:${GRAPH_ROW}px;padding-left:${gw + 8}px`,
        title,
        onclick,
      },
      ...children,
    );
  const items: HTMLElement[] = [];
  if (dirty) {
    items.push(
      line(
        [
          h('span', { class: 'gsub' }, t('uncommitted')),
          h('span', { class: 'gmeta' }, t('nFiles', { n: dirtyCount(repo) })),
        ],
        'unc',
        () => {
          S.tab = 'changes';
          void orca.storage.set('tab', 'changes');
          render();
        },
        t('tipOpenChanges'),
      ),
    );
  }
  for (const c of G.commits) {
    items.push(
      line(
        [
          h('span', { class: 'gsub' }, c.subject),
          ...c.refs.map(refChip),
          h('span', { class: 'gmeta' }, c.author),
          h('span', { class: 'gmeta' }, fmtDate(c.at)),
          h('span', { class: 'gmeta mono' }, c.hash.slice(0, 7)),
        ],
        G.sel === c.hash ? 'cur' : '',
        () => void selectCommit(repo.path, c),
        `${c.hash.slice(0, 7)} · ${c.author} · ${fmtDate(c.at)}`,
      ),
    );
  }
  const list = h(
    'div',
    { class: 'gscroll', style: `flex:${G.sel ? S.paneR : 1} 1 0` },
    h('div', { class: 'ginner' }, svgBox, ...items),
  );
  root.append(list);
  if (G.hasMore)
    root.append(btn(t('loadMore', { n: GRAPH_PAGE }), () => void loadGraph(repo.path, G.limit + GRAPH_PAGE)));
  if (G.sel) {
    const detail = h('div', { class: 'gdetail', style: `flex:${1 - S.paneR} 1 0` }, viewCommitDetail(repo, G));
    root.append(splitter(list, detail), detail);
  }
  return root;
}

function setFileView(v: 'flat' | 'tree'): void {
  S.fileView = v;
  void orca.storage.set('fileView', v);
  render();
}

interface DirLook {
  open: boolean;
  title: Child;
  count?: number;
  extra?: Child[];
}

const plainDir = <T>(n: TreeNode<T>, name: string): DirLook => ({ open: true, title: name, count: allFiles(n).length });

/** Cartelle richiudibili (catene di cartelle con un solo figlio fuse: `src/a/b`), poi i file. */
function treeNodes<T extends { path: string }>(
  node: TreeNode<T>,
  scope: string,
  row: (f: T, tree: boolean) => Node[],
  look: (n: TreeNode<T>, name: string, path: string) => DirLook = plainDir,
  prefix = '',
): Node[] {
  const out: Node[] = [];
  for (const { name, node: cur } of childDirs(node)) {
    const path = `${prefix}${name}/`;
    const { open, title, count, extra } = look(cur, name, path);
    out.push(
      dirSection(
        `t:${scope}:${path}`,
        title,
        () => h('div', { class: 'tree' }, ...treeNodes(cur, scope, row, look, path)),
        open,
        count,
        extra,
      ),
    );
  }
  out.push(...node.files.flatMap((f) => row(f, true)));
  return out;
}

const stCls = (code: string): string => `st-${code === '?' ? 'q' : code}`;

function fileIcon(cls: string): HTMLElement {
  const icon = h('span', { class: `ficon ${cls}` });
  icon.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS.file}"/></svg>`;
  return icon;
}

const iconTheme = () => (document.documentElement.dataset.theme === 'light' ? LIGHT : DARK);

const themeIcon = (name: string, cls = 'ticon'): HTMLElement =>
  h('img', { class: cls, src: `data:image/svg+xml,${encodeURIComponent(SVG[name])}`, alt: '' });

const rowIcon = (path: string, cls: string): HTMLElement =>
  S.fileIcons ? themeIcon(fileIconName(iconTheme(), path)) : fileIcon(cls);

function dirTitle(name: string, title: Child): Child {
  if (!S.fileIcons) return title;
  const theme = iconTheme();
  const icon = (open: boolean) => themeIcon(folderIconName(theme, name, open), open ? 'ticon opened' : 'ticon closed');
  return h('span', {}, icon(false), icon(true), title);
}

const statusCode = (code: string): HTMLElement =>
  h('span', { class: `code ${stCls(code)}`, title: STATUS_KEY[code] ? t(STATUS_KEY[code]) : code }, code);

/** Riga di un file: icona colorata per stato, nome, cartella (solo in lista piatta), lettera di stato a destra. */
function fileRow(
  f: FileEntry,
  tree: boolean,
  selected: boolean,
  onclick: () => void,
  actions: Child[] = [],
): HTMLElement {
  const i = f.path.lastIndexOf('/');
  const desc = (tree ? '' : i >= 0 ? f.path.slice(0, i) : '.') + (f.origPath ? ` ← ${f.origPath}` : '');
  return h(
    'div',
    { class: 'item' + (selected ? ' cur' : ''), onclick },
    h(
      'div',
      { class: 'title frow' },
      rowIcon(f.path, stCls(f.code)),
      h('span', { class: S.fileIcons ? `fname ${stCls(f.code)}` : 'fname' }, f.path.slice(i + 1)),
      ...actions,
      statusCode(f.code),
    ),
    desc && h('div', { class: 'desc' }, desc),
  );
}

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

/** Elenco di file in lista piatta o ad albero, secondo `S.fileView`. */
function fileList<T extends FileEntry>(
  files: T[],
  scope: string,
  isSelected: (f: T) => boolean,
  onSelect: (f: T) => void,
  actions?: (f: T) => Child[],
  below?: (f: T) => Node | null,
  dirActions?: (files: T[]) => Child[],
): HTMLElement {
  const row = (f: T, tree: boolean): Node[] => {
    const r = fileRow(f, tree, isSelected(f), () => onSelect(f), actions?.(f));
    const b = below?.(f);
    return b ? [r, b] : [r];
  };
  const look = (n: TreeNode<T>, name: string): DirLook => {
    const all = allFiles(n);
    return { open: true, title: dirTitle(name, name), count: all.length, extra: dirActions?.(all) };
  };
  return h(
    'div',
    { class: 'list' },
    ...(S.fileView === 'tree' ? treeNodes(buildTree(files), scope, row, look) : files.flatMap((f) => row(f, false))),
  );
}

function fileViewToggle(): HTMLElement {
  return h(
    'span',
    { class: 'row' },
    iconBtn('list', t('tipFlat'), () => setFileView('flat'), S.fileView === 'flat'),
    iconBtn('tree', t('tipTree'), () => setFileView('tree'), S.fileView === 'tree'),
  );
}

function setBookmark(repo: RepoStatus, path: string): void {
  S.bookmarks = toggleRepoBookmark(S.bookmarks, repo.path, path);
  void orca.storage.set('bookmarks', S.bookmarks);
  render();
}

function bookmarkBtn(repo: RepoStatus, path: string, cls: string): HTMLElement {
  const on = S.bookmarks[repo.path]?.includes(path) ?? false;
  return rowBtn('star', t(on ? 'tipUnbookmark' : 'tipBookmark'), () => setBookmark(repo, path), on ? 'bm-on' : cls);
}

function explorerRow(repo: RepoStatus, f: ExplorerFile, withDir = false): HTMLElement {
  const cls = f.code ? stCls(f.code) : '';
  const i = f.path.lastIndexOf('/');
  const send: HTMLElement = rowBtn('send', t('tipSendToAgent'), () => void sendToAgent(repo, f, send), 'act-btn');
  return h(
    'div',
    {
      class: 'item',
      draggable: 'true',
      onclick: () => void openFile(repo, f),
      ondragstart: (e: DragEvent) => {
        if (!e.dataTransfer) return;
        e.dataTransfer.setData('text/plain', agentRef(S.workspacePath, `${repo.path}/${f.path}`));
        e.dataTransfer.effectAllowed = 'copy';
      },
    },
    h(
      'div',
      { class: 'title frow' },
      rowIcon(f.path, cls),
      h('span', { class: `fname ${cls}` }, f.path.slice(i + 1)),
      send,
      rowBtn('folder', t('tipReveal'), () => void revealFile(repo, f), 'act-btn'),
      bookmarkBtn(repo, f.path, 'act-btn'),
      f.code && statusCode(f.code),
    ),
    withDir && i >= 0 && h('div', { class: 'desc' }, f.path.slice(0, i)),
  );
}

function viewExplorer(repo: RepoStatus): HTMLElement {
  if (!S.tree) return h('div', { class: 'muted' }, t('loading'));
  const files = explorerFiles(S.tree.paths, S.files);
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    const code = codes.get(path.slice(0, -1));
    return {
      open: false,
      title: dirTitle(name, code ? h('span', { class: stCls(code) }, name) : name),
      extra: [bookmarkBtn(repo, path, 'sum-btn')],
    };
  };
  return h(
    'div',
    { class: 'stack' },
    h(
      'div',
      { class: 'list' },
      ...treeNodes(buildTree(files), `${repo.path}:explorer`, (f) => [explorerRow(repo, f)], look),
    ),
    S.tree.total > S.tree.paths.length &&
      h('div', { class: 'muted' }, t('treeCapped', { n: S.tree.paths.length, total: S.tree.total })),
  );
}

function viewBookmarks(repo: RepoStatus): HTMLElement {
  const list = S.bookmarks[repo.path] ?? [];
  const toggle = h(
    'div',
    { class: 'row end' },
    iconBtn(
      'filter',
      t('onlyDirty'),
      () => {
        S.bookmarksChanged = !S.bookmarksChanged;
        void orca.storage.set('bookmarksChanged', S.bookmarksChanged);
        render();
      },
      S.bookmarksChanged,
    ),
  );
  if (!list.length) return h('div', { class: 'muted' }, t('noBookmarks'));
  if (!S.tree) return h('div', { class: 'muted' }, t('loading'));
  const files = explorerFiles(S.tree.paths, S.files);
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    const code = codes.get(path.slice(0, -1));
    return { open: S.bookmarksChanged, title: dirTitle(name, code ? h('span', { class: stCls(code) }, name) : name) };
  };
  const items = bookmarkViews(list, files, S.bookmarksChanged).map((b): Node => {
    if (b.missing)
      return h(
        'div',
        { class: 'item missing' },
        h(
          'div',
          { class: 'title frow' },
          h('span', { class: 'fname' }, b.path),
          h('span', { class: 'muted' }, t('bookmarkMissing')),
          bookmarkBtn(repo, b.path, 'act-btn'),
        ),
      );
    if (!b.dir) return explorerRow(repo, b.files[0], true);
    const node = subtree(b.files, b.path);
    const name = b.path.slice(0, -1);
    return dirSection(
      `bm:${repo.path}:${b.path}`,
      dirTitle(name, b.code ? h('span', { class: stCls(b.code) }, name) : name),
      () =>
        h('div', { class: 'tree' }, ...treeNodes(node, `${repo.path}:bm`, (f) => [explorerRow(repo, f)], look, b.path)),
      true,
      b.files.length,
      [bookmarkBtn(repo, b.path, 'sum-btn')],
    );
  });
  return h(
    'div',
    { class: 'stack' },
    toggle,
    h('div', { class: 'list' }, ...items),
    S.tree.total > S.tree.paths.length &&
      h('div', { class: 'muted' }, t('treeCapped', { n: S.tree.paths.length, total: S.tree.total })),
  );
}

function viewCommitDetail(repo: RepoStatus, G: GraphState): HTMLElement {
  const c = G.commits.find((x) => x.hash === G.sel);
  const box = h('div', { class: 'diffbox' });
  if (!c) return box;
  box.append(
    h(
      'div',
      { class: 'row between' },
      h('b', {}, c.hash.slice(0, 10)),
      iconBtn('close', t('tipCloseDetail'), () => {
        G.sel = null;
        G.detail = null;
        G.fileSel = null;
        render();
      }),
    ),
    h('div', { class: 'muted' }, `${c.author} · ${fmtDate(c.at)}`),
  );
  if (c.refs.length) box.append(h('div', { class: 'row wrap' }, ...c.refs.map(refChip)));
  if (G.note) box.append(h('div', { class: 'muted' }, G.note));
  if (G.detail) {
    // Messaggio compresso: la prima riga è l'intestazione, il resto si apre a richiesta.
    const { subject, rest } = splitMessage(G.detail.body);
    box.append(
      rest
        ? section('cmsg', subject, h('pre', { class: 'cmsg' }, rest), false)
        : h('div', { class: 'cmsg-one' }, subject),
    );
    const files = G.detail.files;
    box.append(
      h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: files.length })), fileViewToggle()),
      fileList(
        files,
        `c:${G.sel}`,
        (f) => G.fileSel === f,
        (f) => showGraphFile(repo, f),
      ),
    );
  }
  return box;
}

/** Divisore trascinabile: sposta la quota di altezza tra lista e dettaglio (somma costante); salva al rilascio. */
function splitter(list: HTMLElement, detail: HTMLElement): HTMLElement {
  const bar = h('div', {
    class: 'vsplit',
    title: t('tipSplitter'),
    role: 'separator',
    'aria-orientation': 'horizontal',
    tabindex: 0,
  });
  bar.addEventListener('keydown', (ev) => {
    const next = stepPane(S.paneR, ev.key);
    if (next === null) return;
    ev.preventDefault();
    S.paneR = next;
    list.style.flex = `${S.paneR} 1 0`;
    detail.style.flex = `${1 - S.paneR} 1 0`;
    void orca.storage.set('paneR', S.paneR);
  });
  bar.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    bar.setPointerCapture(ev.pointerId);
    const y0 = ev.clientY;
    const l0 = list.offsetHeight;
    const total = l0 + detail.offsetHeight;
    if (dragPane(l0, 0, total, MIN_PANE) === null) return;
    const move = (e: PointerEvent) => {
      S.paneR = dragPane(l0, e.clientY - y0, total, MIN_PANE)!;
      list.style.flex = `${S.paneR} 1 0`;
      detail.style.flex = `${1 - S.paneR} 1 0`;
    };
    const end = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', end);
      bar.removeEventListener('pointercancel', end);
      void orca.storage.set('paneR', S.paneR);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  });
  return bar;
}

function viewDetail(): HTMLElement {
  const repo = selectedRepo();
  if (!repo) return h('div', { class: 'muted' }, t('pickRepo'));
  const tabs: [Tab, string, keyof typeof ICONS][] = [
    ['explorer', t('tabExplorer'), 'folder'],
    ['bookmarks', t('tabBookmarks'), 'star'],
    ['changes', t('tabChanges'), 'diff'],
    ['branches', t('tabBranches'), 'branch'],
    ['graph', t('tabGraph'), 'history'],
  ];
  return h(
    'div',
    { class: 'stack' + (S.tab === 'graph' ? ' dfill' : '') },
    h(
      'div',
      { class: 'row between' },
      h('b', {}, repo.name),
      iconBtn('external', t('tipOpenWorkspace'), () => void openRepo(repo)),
    ),
    h(
      'div',
      { class: 'tabs' },
      ...tabs.map(([id, label, icon]) =>
        h(
          'button',
          {
            class: 'tab' + (S.tab === id ? ' on' : ''),
            title: label,
            'aria-label': label,
            onclick: () => {
              S.tab = id;
              void orca.storage.set('tab', id);
              if (id === 'graph' && !S.graph) void loadGraph(repo.path);
              if (usesTree(S.tab)) void loadTree(repo.path);
              render();
            },
          },
          svgIcon(icon, 'tico'),
          h('span', { class: 'tlabel' }, label),
        ),
      ),
    ),
    S.tab === 'changes'
      ? viewChanges(repo)
      : S.tab === 'branches'
        ? viewBranches(repo)
        : S.tab === 'graph'
          ? viewGraph(repo)
          : S.tab === 'bookmarks'
            ? viewBookmarks(repo)
            : viewExplorer(repo),
  );
}

const app = h('div', { id: 'app' });
document.body.append(app);

const probe = h('div', { style: 'display:none' });
document.body.append(probe);

/** Dice al frame se il tema è scuro o chiaro (scrollbar, select e checkbox di sistema): dedotto dalla luminanza dello sfondo. */
function applyColorScheme(): void {
  probe.style.background = 'var(--orca-background)'; // il body usa color-mix: il valore calcolato non è un semplice rgb()
  const theme = themeOf(getComputedStyle(probe).backgroundColor);
  if (!theme) return;
  const root = document.documentElement;
  if (root.dataset.theme === theme) return; // evita di riattivare l'osservatore sotto
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
}
// Orca cambia le variabili del tema sul frame già aperto: si rilegge senza aspettare un render.
new MutationObserver(() => {
  const before = document.documentElement.dataset.theme;
  applyColorScheme();
  if (S.fileIcons && document.documentElement.dataset.theme !== before) render();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['style', 'class'],
});

let restoreScroll: number | null = null;

function render(): void {
  hideTip();
  const scroll = app.scrollTop;
  applyColorScheme();
  const hiddenN = S.repos.length - activeRepos().length;
  if (hiddenN === 0) S.showHidden = false;
  const parts: Child[] = [
    S.root &&
      h(
        'div',
        {
          class: 'group',
          title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
        },
        h('b', { class: 'trunc' }, groupName()),
        h('span', { class: 'muted trunc' }, sourceText(S.source, t)),
      ),
    h(
      'div',
      { class: 'row between' },
      viewSummary(),
      h(
        'span',
        { class: 'row' },
        iconBtn('refresh', t('tipRefresh'), () => void refresh()),
        iconBtn('download', t('tipFetch', { group: groupName(), n: activeRepos().length }), () => void fetchAll()),
      ),
    ),
    h(
      'div',
      { class: 'row between' },
      h(
        'label',
        { class: 'row' },
        h('input', {
          type: 'checkbox',
          checked: S.onlyDirty,
          onchange: (e: Event) => {
            S.onlyDirty = (e.target as HTMLInputElement).checked;
            void orca.storage.set('onlyDirty', S.onlyDirty);
            render();
          },
        }),
        t('onlyDirty'),
      ),
      h(
        'span',
        { class: 'row' },
        hiddenN > 0 &&
          h(
            'button',
            {
              class: 'btn' + (S.showHidden ? ' primary' : ''),
              title: t('tipShowHidden'),
              onclick: () => {
                S.showHidden = !S.showHidden;
                render();
              },
            },
            t('hiddenCount', { n: hiddenN }),
          ),
        iconBtn('list', t('tipRepoFlat'), () => setRepoView('flat'), S.repoView === 'flat'),
        iconBtn('tree', t('tipRepoTree'), () => setRepoView('tree'), S.repoView === 'tree'),
      ),
    ),
    S.failure && h('div', { class: 'note err' }, S.failure),
    S.skipped.length > 0 &&
      h(
        'div',
        { class: 'note warn' },
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'fill' }, t('skippedRepos', { n: S.skipped.length })),
          S.root &&
            S.skipped.some((r) => r.reason === 'outside-trusted') &&
            trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) })),
        ),
        ...S.skipped.map((r) =>
          h(
            'div',
            { class: 'row' },
            h(
              'span',
              { class: 'trunc fill', title: r.path },
              `${r.name}: ${t(SKIP_KEYS[r.reason], { detail: r.detail })}`,
            ),
            r.reason === 'outside-trusted' && trustBtn(r.path, t('lblTrust')),
          ),
        ),
      ),
    S.note &&
      h(
        'div',
        {
          class: 'note warn',
          title: t('tipDismiss'),
          onclick: () => {
            S.note = '';
            render();
          },
        },
        S.note,
      ),
    viewRepos(),
    h('hr'),
    viewDetail(),
  ];
  const focused = document.activeElement as HTMLTextAreaElement | null;
  const keep = focused?.id ? { id: focused.id, start: focused.selectionStart, end: focused.selectionEnd } : null;
  app.replaceChildren(...parts.filter((c): c is Node => !!c));
  app.scrollTop = scroll;
  const again = keep && (document.getElementById(keep.id) as HTMLTextAreaElement | null);
  if (again) {
    again.focus({ preventScroll: true });
    if (keep.start !== null && keep.start !== undefined) again.setSelectionRange(keep.start, keep.end);
  }
  // Ripristino dello scroll salvato: il contenuto cresce man mano che arrivano i file, quindi si riapplica finché non ha finito.
  if (restoreScroll !== null) {
    app.scrollTop = restoreScroll;
    if (!S.filesLoading) restoreScroll = null;
  }
}

// Tooltip proprio: il `title` nativo non compare nel pannello di Orca. Delega su qualunque [title].
const tip = h('div', { class: 'tip' });
document.body.append(tip);
let tipTimer: number | undefined;
function hideTip(): void {
  clearTimeout(tipTimer);
  tip.style.display = 'none';
}
document.addEventListener('mouseover', (e) => {
  const el = (e.target as Element).closest?.('[title],[data-tip]') as HTMLElement | null;
  hideTip();
  if (!el) return;
  const text = el.getAttribute('title');
  if (text) {
    el.dataset.tip = text;
    el.removeAttribute('title');
  } // evita il doppio tooltip nativo
  if (!el.dataset.tip) return;
  tipTimer = window.setTimeout(() => {
    tip.textContent = el.dataset.tip ?? '';
    tip.style.display = 'block';
    const r = el.getBoundingClientRect();
    const size = { width: tip.offsetWidth, height: tip.offsetHeight };
    const at = tipPosition(r, size, { width: window.innerWidth, height: window.innerHeight });
    tip.style.left = `${at.left}px`;
    tip.style.top = `${at.top}px`;
  }, 350);
});
document.addEventListener('mouseout', hideTip);
document.addEventListener('pointerdown', hideTip);

const STYLE = `
:root { --green:#73c991; --yellow:#e2c08d; --blue:#6cb6ff; --red:#f0705f; --purple:#b392f0; --orange:#ff9f43;
  --c-ok:var(--green); --c-warn:var(--yellow); --c-info:var(--blue); --c-danger:var(--red); --c-purple:var(--purple); --c-conflict:var(--orange);
  --accent:#2f6feb; --on-accent:#fff;
  --bg-err:rgba(248,81,73,.2); --bg-warn:rgba(210,153,34,.2); --bg-ok:rgba(63,185,80,.2);
  --surface: color-mix(in srgb, var(--orca-foreground) 6%, var(--orca-background));
  --line: color-mix(in srgb, var(--orca-foreground) 16%, transparent); --hover: color-mix(in srgb, var(--orca-foreground) 8%, transparent);
  --sel: color-mix(in srgb, var(--orca-foreground) 15%, transparent); --dim: color-mix(in srgb, var(--orca-foreground) 62%, transparent);
  --shadow-popup:0 2px 8px rgba(0,0,0,.4);
  --font-ui:system-ui, sans-serif; --font-mono:ui-monospace,SFMono-Regular,Menlo,monospace; --font-mono-plain:ui-monospace,monospace;
  --text-2xs:11px; --text-xs:11.5px; --text-sm:12px; --text-md:12.5px; --text-base:13px;
  --radius:6px; --radius-sm:4px }
.menu { position:fixed; z-index:900; min-width:160px; max-width:280px; padding:4px; border-radius:var(--radius); display:flex; flex-direction:column;
  color:var(--orca-foreground); background:var(--orca-background); border:1px solid var(--line); box-shadow:var(--shadow-popup) }
.menu-head { font-size:var(--text-2xs); color:var(--dim); padding:2px 8px 4px }
.menu-item { font:inherit; font-size:var(--text-sm); text-align:left; display:flex; align-items:baseline; gap:8px; padding:4px 8px; border:0; border-radius:var(--radius-sm); color:inherit; background:transparent; cursor:pointer; min-width:0 }
.menu-item:hover, .menu-item:focus-visible { background:var(--hover); outline:none }
.menu-label { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.tip { display:none; position:fixed; z-index:1000; max-width:260px; padding:4px 8px; border-radius:5px; font-size:var(--text-sm); line-height:1.35;
  pointer-events:none; color:var(--orca-foreground); background:var(--orca-background); border:1px solid var(--line); box-shadow:var(--shadow-popup) }
html, body { height:100% }
body { margin:0; padding:10px 0; height:100vh; box-sizing:border-box; display:flex; flex-direction:column; font:var(--text-base) var(--font-ui); color:var(--orca-foreground);
  background:var(--surface); }
#app { display:flex; flex-direction:column; gap:8px; flex:1; min-height:0; padding:0 14px; overflow:auto; scrollbar-gutter:stable }
.dfill { flex:1 1 0; min-height:360px } .gfill { flex:1 1 0; min-height:0 }
.row { display:flex; gap:6px; align-items:center } .between { justify-content:space-between }
.fill { flex:1; min-width:0 } .trust-btn { flex:none; padding:1px 6px; font-size:var(--text-2xs) }
.stack { display:flex; flex-direction:column; gap:8px }
:root[data-theme='light'] { --c-conflict:#b45309; --c-warn:#8a5a00; --c-danger:#b42318; --c-info:#0b5cad; --c-ok:#1a7f37; --c-purple:#6f42c1 }
[role='button']:focus-visible, .vsplit:focus-visible { outline:1px solid var(--c-info); outline-offset:-1px }
.muted { color:var(--dim); font-size:var(--text-sm) } .dim { color:var(--dim) } .trunc { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.mono { font-family:var(--font-mono) }
hr { width:100%; border:0; border-top:1px solid var(--line); margin:2px 0 }
.btn { font:inherit; font-size:var(--text-sm); padding:3px 9px; border-radius:var(--radius); cursor:pointer; color:inherit; background:transparent; border:1px solid var(--line) }
.ico-btn { display:inline-flex; align-items:center; justify-content:center; padding:4px 6px } .ico-btn svg { display:block }
.btn:hover { background:var(--hover) } .btn.primary { background:var(--accent); border-color:var(--accent); color:var(--on-accent) }
.btn:disabled { opacity:.5; cursor:default }
.commit-box { gap:6px }
.commit-msg { font:inherit; font-size:var(--text-sm); padding:4px 6px; border-radius:var(--radius); resize:vertical; color:inherit; background:transparent; border:1px solid var(--line) }
.commit-msg:focus { outline:1px solid var(--c-info); outline-offset:-1px }
.group { display:flex; flex-direction:column; gap:1px; min-width:0 } .group b { font-size:var(--text-base) }
.chips { display:flex; flex-wrap:wrap; gap:4px; min-width:0 }
.chip { font-size:var(--text-2xs); padding:1px 8px; border-radius:10px; border:1px solid var(--line); color:var(--dim) }
.chip.c-warn { color:var(--c-warn); border-color:color-mix(in srgb, var(--c-warn) 45%, transparent) } .chip.c-danger { color:var(--c-danger); border-color:color-mix(in srgb, var(--c-danger) 50%, transparent) }
.chip.c-info { color:var(--c-info); border-color:color-mix(in srgb, var(--c-info) 45%, transparent) } .chip.c-ok { color:var(--c-ok); border-color:color-mix(in srgb, var(--c-ok) 45%, transparent) }
.list { display:flex; flex-direction:column }
.item { padding:4px 8px; cursor:pointer } .item:hover { background:var(--hover) }
.item.cur { background:var(--sel) }
.row-btn { flex:none; padding:2px 3px; margin:-4px 0; border-color:transparent; opacity:0; color:var(--dim) }
.row-btn:hover { color:var(--orca-foreground) } .act-btn + .act-btn { margin-left:-5px }
.row-btn.primary { opacity:1; color:var(--on-accent) } .act-btn { display:none }
.row-btn.bm-on { opacity:1; color:var(--c-warn) } .bm-on svg { fill:currentColor } .item.missing .fname { text-decoration:line-through; color:var(--dim) }
.item:hover > .title > .row-btn, summary:hover > .hide-btn, summary:hover > .sum-btn, .row-btn:focus-visible, .item.hidden .hide-btn { opacity:1 }
.item:hover > .title > .act-btn, .item.cur > .title > .act-btn, .item:focus-within > .title > .act-btn { display:inline-flex; opacity:1 }
.inline-hist { margin:2px 0 6px 20px; padding-left:8px; border-left:1px solid var(--line) }
.item.hidden { opacity:.5 }
.list > .item { margin:0 -14px; padding:4px 14px } .tree > .item { margin-right:-14px; padding-right:14px }
.title { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.desc { font-size:var(--text-xs); color:var(--dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.repo { padding-top:6px; padding-bottom:6px } .repo .desc { margin-top:2px; gap:6px }
.dot { flex:none; width:8px; height:8px; border-radius:50% } .spin { flex:none; width:8px; height:8px; box-sizing:border-box; border-radius:50%; border:1.5px solid color-mix(in srgb, var(--orca-foreground) 25%, transparent); border-top-color:var(--orca-foreground); animation:spin .8s linear infinite } @keyframes spin { to { transform:rotate(360deg) } } .d-ok { background:var(--green) } .d-warn { background:var(--yellow) } .d-info { background:var(--blue) }
.d-danger { background:var(--red) } .d-err { background:transparent; border:1.5px solid var(--red); box-sizing:border-box }
.arrows { flex:none; font:var(--text-xs) var(--font-mono-plain); color:var(--dim) } .branch { color:var(--orca-foreground); opacity:.85 }
.err-text { color:var(--c-danger) }
.branch { flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.pill { flex:none; font:var(--text-2xs) var(--font-mono-plain); padding:0 6px; border-radius:8px; background:var(--hover) }
.p-ok { color:var(--c-ok) } .p-warn { color:var(--c-warn) } .p-danger { color:var(--c-danger) } .p-dim { color:var(--dim) }
.ficon { flex:none; display:inline-flex } .ficon svg { display:block }
.ticon { flex:none; width:14px; height:14px } .stitle .ticon { vertical-align:text-bottom; margin-right:6px }
details[open] > summary .ticon.closed, details:not([open]) > summary .ticon.opened { display:none }
.code { flex:none; width:14px; text-align:right; font:700 var(--text-2xs) var(--font-mono-plain) }
.st-M { color:var(--c-warn) } .st-A, .st-q { color:var(--c-ok) } .st-D { color:var(--c-danger) } .st-R, .st-C { color:var(--c-info) } .st-U { color:var(--c-conflict) } .st-T { color:var(--c-purple) }
.frow { display:flex; align-items:center; gap:6px } .fname { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis }
summary { cursor:pointer; display:flex; align-items:center; gap:6px; padding:3px 0; list-style:none; user-select:none }
summary::-webkit-details-marker { display:none }
summary::before { content:'›'; flex:none; width:10px; font-size:14px; line-height:1; color:var(--dim); transition:transform .1s }
details[open] > summary::before { transform:rotate(90deg) }
.stitle { flex:1; min-width:0; font-size:var(--text-2xs); font-weight:600; letter-spacing:.04em; text-transform:uppercase; color:var(--dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.cnt { flex:none; min-width:14px; text-align:right; font-size:var(--text-2xs); font-weight:600; color:var(--dim) }
details.dir > summary .stitle { text-transform:none; letter-spacing:0; font-size:var(--text-md); font-weight:500 }
details:not(.dir) > .list { padding-left:12px }
.tabs { display:flex; border-bottom:1px solid var(--line); container-type:inline-size }
.tab .tico { display:none } .end { justify-content:flex-end }
@container (max-width: 440px) { .tab { flex:1 1 0; display:inline-flex; justify-content:center; padding:6px 0 } .tab .tico { display:inline-flex } .tab .tlabel { display:none } }
.tab { font:inherit; background:none; border:0; color:var(--dim); padding:5px 10px; cursor:pointer; border-bottom:2px solid transparent }
.tab.on { color:var(--orca-foreground); border-bottom-color:var(--orca-foreground) }
.note { padding:6px 8px; border-radius:var(--radius); font-size:var(--text-sm); white-space:pre-wrap }
.note.err { background:var(--bg-err) } .note.warn { background:var(--bg-warn) } .note.ok { background:var(--bg-ok) }
.confirm { padding:6px 8px; border-radius:var(--radius); background:var(--hover) }
.diffbox { display:flex; flex-direction:column; gap:6px; margin-top:4px }
.row.wrap { flex-wrap:wrap }
.vsplit { height:6px; margin:-2px 0; cursor:row-resize; border-radius:3px; background:var(--line); flex:none; touch-action:none }
.vsplit:hover { background:var(--accent) }
.gdetail { overflow:auto; min-height:80px; padding-right:14px; box-sizing:border-box; scrollbar-gutter:stable }
.cmsg-one { font-size:var(--text-sm); opacity:.9 }
.gscroll { overflow:auto; scrollbar-gutter:stable; min-height:80px; container-type:inline-size; border:1px solid var(--line); border-radius:var(--radius) }
.ginner { position:relative }
.gsvg { position:absolute; left:0; top:0; overflow:hidden; pointer-events:none }
.grow { display:flex; align-items:center; gap:6px; box-sizing:border-box; padding-right:8px; cursor:pointer; white-space:nowrap }
.grow:hover { background:var(--hover) } .grow.cur { background:var(--sel) }
.gsub { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis } .grow.unc .gsub { font-style:italic; opacity:.8 }
.gmeta { display:none; font-size:var(--text-xs); color:var(--dim) } .gmeta.mono { font-family:var(--font-mono-plain) }
@container (min-width: 560px) { .gmeta { display:inline } }
.ref { font-size:var(--text-2xs); padding:0 7px; border-radius:9px; border:1px solid var(--line); color:var(--dim); max-width:150px; overflow:hidden; text-overflow:ellipsis; flex:none }
.ref.head { color:var(--c-info); border-color:color-mix(in srgb, var(--c-info) 60%, transparent) } .ref.remote { color:var(--c-purple); border-color:color-mix(in srgb, var(--c-purple) 55%, transparent) }
.ref.tag { color:var(--c-warn); border-color:color-mix(in srgb, var(--c-warn) 55%, transparent) } .ref.cur { font-weight:700 }
.tree { margin-left:10px; padding-left:6px; border-left:1px solid var(--line) }
.cmsg { margin:0; white-space:pre-wrap; font:var(--text-sm) var(--font-mono-plain); opacity:.9 }
.histlist { max-height:30vh; overflow:auto }
.histlist > .item { margin:0; padding:4px 6px }
.row:has(> .select), .select { min-width:0 }
.select { position:relative; display:inline-flex }
.select > select { appearance:none; min-width:0; max-width:100%; padding-right:26px; text-overflow:ellipsis }
.select::after { content:''; position:absolute; right:10px; top:50%; width:5px; height:5px; border:solid var(--dim); border-width:0 1.5px 1.5px 0; transform:translateY(-70%) rotate(45deg); pointer-events:none }
`;
document.head.append(h('style', {}, STYLE));

// avvio: preferenze salvate, primo caricamento, eventi, auto-refresh
void (async () => {
  const read = async (get: (key: string) => Promise<unknown>, keys: string[]): Promise<Record<string, unknown>> => {
    const values: Record<string, unknown> = {};
    for (const key of keys) values[key] = await get(key);
    return values;
  };
  const { hidden, selected, scroll, closed, ...prefs } = parsePrefs(
    await read(
      (k) => orca.storage.get(k),
      [
        'onlyDirty',
        'hidden',
        'repoView',
        'tab',
        'bookmarks',
        'bookmarksChanged',
        'graphRemotes',
        'fileView',
        'paneR',
        'view',
      ],
    ),
  );
  const settings = await read((k) => orca.settings.get(k), ['language', 'changesLayout', 'changesClick', 'fileIcons']);
  lang = resolveLang(settings.language, navigator.language);
  t = makeT(lang);
  Object.assign(S, prefs, parseViewSettings(settings), { hidden: new Set(hidden), closed: new Set(closed) });
  render();
  await refresh();
  if (selected && activeRepos().some((r) => r.path === selected)) {
    restoreScroll = scroll;
    await select(selected);
  }
  app.addEventListener('scroll', saveView);
  let debounce: ReturnType<typeof setTimeout> | undefined;
  orca.on('workspace.changed', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void refresh(), 300);
  });
  const sec = await orca.settings.get('refreshSeconds');
  if (typeof sec === 'number' && sec > 0) {
    // setTimeout riarmato a fine giro: se un giro dura più dell'intervallo non si sovrappongono.
    const tick = (): void => {
      void refresh().finally(() => setTimeout(tick, sec * 1000));
    };
    setTimeout(tick, sec * 1000);
  }
})();
