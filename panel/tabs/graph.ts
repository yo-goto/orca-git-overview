import { graphRows, layoutGraph, renderGraphSvg, splitMessage } from '../../shared/graph';
import { beginCommit, closeCommit, endCommit } from '../../shared/graphstate';
import { dragPane, stepPane } from '../../shared/place';
import { dirtyCount } from '../../shared/summary';
import { type FileEntry, type GraphCommit, type RepoStatus } from '../../src/protocol';
import { req } from '../rpc';
import { t, type GraphState, GRAPH_PAGE, S, msg, render } from '../state';
import { type Child, h, btn, iconBtn } from '../dom';
import { section } from '../section';
import { fmtDate } from '../format';
import { fileList, fileViewToggle } from '../file-list';
import { previewDiff } from '../file-actions';
import { loadGraph } from '../loaders';

export const MIN_PANE = 80;

export const GRAPH_MAX_WIDTH = 120;

export const GRAPH_ROW = 24;

export async function selectCommit(repoPath: string, c: GraphCommit): Promise<void> {
  const G = S.graph;
  if (!G) return;
  beginCommit(G, c.hash, t('loadingCommit'));
  render();
  try {
    const a = await req('commit.detail', { path: repoPath, hash: c.hash });
    if (S.graph === G) endCommit(G, c.hash, { detail: a });
  } catch (e) {
    if (S.graph === G) endCommit(G, c.hash, { error: t('commitErr', { msg: msg(e) }) });
  }
  render();
}

export function showGraphFile(repo: RepoStatus, f: FileEntry): void {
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

export function refChip(r: GraphCommit['refs'][number]): HTMLElement {
  return h('span', { class: `ref ${r.kind}` + (r.current ? ' cur' : ''), title: r.name }, r.name);
}

export function viewGraph(repo: RepoStatus): HTMLElement {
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

export function viewCommitDetail(repo: RepoStatus, G: GraphState): HTMLElement {
  const c = G.commits.find((x) => x.hash === G.sel);
  const box = h('div', { class: 'diffbox' });
  if (!c) return box;
  box.append(
    h(
      'div',
      { class: 'row between' },
      h('b', {}, c.hash.slice(0, 10)),
      iconBtn('close', t('tipCloseDetail'), () => {
        closeCommit(G);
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
export function splitter(list: HTMLElement, detail: HTMLElement): HTMLElement {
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
