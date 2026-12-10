import { renderGraphSvg } from '../../dom/graph-svg';
import { CURRENT_BRANCH, graphRows, layoutGraph } from '../../core/graph/layout';
import { beginCommit, endCommit } from '../../core/graph/state';
import { dirtyCount } from '../../core/repo/summary';
import { type GraphCommit, type RepoStatus } from '../../protocol/protocol';
import { req } from '../rpc';
import { t, GRAPH_PAGE, type GraphState, S, knownBranches, msg, render } from '../state';
import { type Child, h, btn, muted, checkbox } from '../dom';
import { setPref } from '../persist';
import { fmtDate } from '../format';
import { loadGraph } from '../loaders';
import { splitter } from '../splitter';
import { refChip, viewCommitDetail } from './commit-detail';

const GRAPH_MAX_WIDTH = 120;

const GRAPH_ROW = 24;

async function selectCommit(repoPath: string, c: GraphCommit): Promise<void> {
  const G = S.graph;
  if (!G) return;
  S.graph = beginCommit(G, c.hash);
  render();
  const same = (): GraphState | null => (S.graph?.ticket === G.ticket ? S.graph : null);
  try {
    const a = await req('commit.detail', { path: repoPath, hash: c.hash });
    const g = same();
    if (g) S.graph = endCommit(g, c.hash, { detail: a });
  } catch (e) {
    const g = same();
    if (g) S.graph = endCommit(g, c.hash, { error: t('commitErr', { msg: msg(e) }) });
  }
  render();
}

export function viewGraph(repo: RepoStatus): HTMLElement {
  const G = S.graph;
  const root = h('div', { class: 'stack gfill' });
  if (!G) {
    root.append(muted(t('loading')));
    return root;
  }
  const locals = knownBranches().filter((b) => !b.remote);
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
              onchange: (e: Event) => {
                if (e.target instanceof HTMLSelectElement) void loadGraph(repo.path, G.limit, e.target.value);
              },
            },
            h('option', { value: '', selected: !G.branch }, t('allBranches')),
            h(
              'option',
              { value: CURRENT_BRANCH, selected: G.branch === CURRENT_BRANCH },
              t('currentBranch', { name: repo.detached ? t('detached') : repo.branch }),
            ),
            ...locals.map((b) => h('option', { value: b.name, selected: G.branch === b.name }, b.name)),
          ),
        ),
        checkbox(t('remotesLabel'), S.graphRemotes, (on) => {
          setPref('graphRemotes', on);
          void loadGraph(repo.path, G.limit);
        }),
      ),
      G.loading && h('span', { class: 'muted' }, t('loading')),
    ),
  );
  if (G.note) root.append(h('div', { class: 'note warn' }, G.note));

  const {
    rows,
    uncommitted: dirty,
    key,
  } = graphRows(G.commits, G.head, { branch: G.branch, dirty: dirtyCount(repo) > 0 });
  if (G.layoutKey !== key || !G.layout) {
    G.layout = layoutGraph(rows, G.head);
    G.layoutKey = key;
    G.svg = renderGraphSvg(G.layout);
  }
  const gw = Math.min(G.layout.width, GRAPH_MAX_WIDTH);

  const svgBox = h(
    'div',
    { class: 'gsvg', style: `width:${gw}px;height:${G.layout.height}px` },
    G.svg ?? renderGraphSvg(G.layout),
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
          setPref('tab', 'changes');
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
        G.commit?.hash === c.hash ? 'cur' : '',
        () => void selectCommit(repo.path, c),
        `${c.hash.slice(0, 7)} · ${c.author} · ${fmtDate(c.at)}`,
      ),
    );
  }
  const list = h(
    'div',
    { class: 'gscroll', style: `flex:${G.commit ? S.paneR : 1} 1 0` },
    h('div', { class: 'ginner' }, svgBox, ...items),
  );
  root.append(list);
  if (G.hasMore)
    root.append(btn(t('loadMore', { n: GRAPH_PAGE }), () => void loadGraph(repo.path, G.limit + GRAPH_PAGE)));
  if (G.commit) {
    const detail = h(
      'div',
      { class: 'gdetail', style: `flex:${1 - S.paneR} 1 0` },
      viewCommitDetail(repo, G, G.commit),
    );
    root.append(splitter(list, detail), detail);
  }
  return root;
}
