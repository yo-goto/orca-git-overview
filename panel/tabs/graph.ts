import { type GraphCommit, type ReadableRepo } from '../../protocol/protocol';

import { CURRENT_BRANCH, graphRows, layoutGraph, type GraphLayout } from '../../core/graph/layout';
import { dirtyCount } from '../../core/repo/summary';

import { renderGraphSvg } from '../../dom/graph-svg';

import { type Child, h, btn, muted, checkbox } from '../dom';
import { fmtDate } from '../format';
import { loadGraph } from '../loaders';
import { setPref } from '../persist';
import { req } from '../rpc';
import { splitter } from '../splitter';
import { t, GRAPH_PAGE, S, dispatch, knownBranches, msg, render } from '../state';

import { refChip, viewCommitDetail } from './commit-detail';

const GRAPH_MAX_WIDTH = 120;

const GRAPH_ROW = 24;

type GraphLine = { readonly cls: string; readonly onclick: () => void; readonly title: string };

/** SVG already built for the layout: reused until the layout changes. */
let drawn: { readonly key: string; readonly layout: GraphLayout; readonly svg: SVGSVGElement } | undefined;

const selectCommit = async (repoPath: string, c: GraphCommit): Promise<void> => {
  const session = S.graph?.session;
  if (session === undefined) return;
  dispatch({ type: 'commitOpen', hash: c.hash });
  render();
  try {
    const detail = await req('commit.detail', { path: repoPath, hash: c.hash });
    dispatch({ type: 'commitLoaded', session, hash: c.hash, detail });
  } catch (e) {
    dispatch({ type: 'commitFailed', session, hash: c.hash, error: t('commitErr', { msg: msg(e) }) });
  }
  render();
};

export const viewGraph = (repo: ReadableRepo): HTMLElement => {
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
  if (drawn?.key !== key) {
    const layout = layoutGraph(rows, G.head);
    drawn = { key, layout, svg: renderGraphSvg(layout) };
  }
  const { layout, svg } = drawn;
  const gw = Math.min(layout.width, GRAPH_MAX_WIDTH);

  const svgBox = h('div', { class: 'gsvg', style: `width:${gw}px;height:${layout.height}px` }, svg);
  const line = (children: Child[], { cls, onclick, title }: GraphLine) =>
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
        {
          cls: 'unc',
          onclick: () => {
            setPref('tab', 'changes');
            render();
          },
          title: t('tipOpenChanges'),
        },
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
        {
          cls: G.commit?.hash === c.hash ? 'cur' : '',
          onclick: () => void selectCommit(repo.path, c),
          title: `${c.hash.slice(0, 7)} · ${c.author} · ${fmtDate(c.at)}`,
        },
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
    root.append(
      btn({ label: t('loadMore', { n: GRAPH_PAGE }), onclick: () => void loadGraph(repo.path, G.limit + GRAPH_PAGE) }),
    );
  if (G.commit) {
    const detail = h(
      'div',
      { class: 'gdetail', style: `flex:${1 - S.paneR} 1 0` },
      viewCommitDetail(repo, G, G.commit),
    );
    root.append(splitter(list, detail), detail);
  }
  return root;
};
