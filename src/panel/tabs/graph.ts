import { type GraphCommit, type ReadableRepo } from '../../protocol/protocol';

import { layoutGraph, type GraphLayout } from '../../core/graph/layout';
import {
  graphTabView,
  switchTarget,
  type BranchOption,
  type GraphLine as GraphTabLine,
  type GraphTabView,
} from '../../core/panel/graph-tab';
import { PANE_KEYS } from '../../core/panel/panes';

import { renderGraphSvg } from '../../dom/graph-svg';

import { type Child, h, btn, muted, checkbox } from '../dom';
import { fmtDate } from '../format';
import { loadGraph } from '../loaders';
import { setPref } from '../persist';
import { req } from '../rpc';
import { t, GRAPH_PAGE, S, dispatch, knownBranches, msg } from '../state';
import { switchPrompt } from '../switch';

import { refLabel } from './commit-detail';

const GRAPH_MAX_WIDTH = 120;

const GRAPH_ROW = 24;

type ReadyView = Extract<GraphTabView, { readonly type: 'ready' }>;

type LineOptions = { readonly cls: string; readonly onclick: () => void; readonly title: string };

/** SVG already built for the layout: reused until the layout changes. */
let drawn: { readonly key: string; readonly layout: GraphLayout; readonly svg: SVGSVGElement } | undefined;

const selectCommit = async (repoPath: string, c: GraphCommit): Promise<void> => {
  const session = S.graph?.session;
  if (session === undefined) return;
  dispatch({ type: 'commitOpen', hash: c.hash });
  dispatch({ type: 'section', key: PANE_KEYS.commit, closed: false });
  try {
    const detail = await req('commit.detail', { path: repoPath, hash: c.hash });
    dispatch({ type: 'commitLoaded', session, hash: c.hash, detail });
  } catch (e) {
    dispatch({ type: 'commitFailed', session, hash: c.hash, error: t('commitErr', { msg: msg(e) }) });
  }
};

const branchOptionLabel = (label: BranchOption['label']): string => {
  if (label.type === 'all') return t('allBranches');
  if (label.type === 'named') return label.name;
  return t('currentBranch', { name: label.branch.type === 'detached' ? t('detached') : label.branch.name });
};

const toolbar = (repo: ReadableRepo, v: ReadyView): HTMLElement =>
  h(
    'div',
    { class: 'hstack between' },
    h(
      'span',
      { class: 'hstack' },
      h(
        'span',
        { class: 'select' },
        h(
          'select',
          {
            class: 'btn',
            title: t('tipBranchSel'),
            onchange: (e: Event) => {
              if (e.target instanceof HTMLSelectElement) void loadGraph(repo.path, v.limit, e.target.value);
            },
          },
          ...v.branches.map((b) => h('option', { value: b.value, selected: b.selected }, branchOptionLabel(b.label))),
        ),
      ),
      checkbox(t('remotesLabel'), v.remotes, (on) => {
        setPref('graphRemotes', on);
        void loadGraph(repo.path, v.limit);
      }),
    ),
    v.loading && h('span', { class: 'muted' }, t('loading')),
  );

const graphRef = (hash: string, ref: GraphCommit['refs'][number]): HTMLElement => {
  const target = switchTarget(ref, knownBranches());
  if (target === undefined) return refLabel(ref);
  const title = t('tipSwitchBranch', { name: ref.name });
  return h(
    'button',
    {
      class: `ref ${ref.kind} ref-switch`,
      title,
      'aria-label': title,
      'data-key': `ref:${hash}:${ref.kind}:${ref.name}`,
      onclick: (e: Event) => {
        e.stopPropagation();
        dispatch({ type: 'target', branch: target });
      },
    },
    ref.name,
  );
};

const graphLine = (line: GraphTabLine, repo: ReadableRepo, gw: number): HTMLElement => {
  if (line.type === 'uncommitted')
    return lineBox(
      [h('span', { class: 'gsub' }, t('uncommitted')), h('span', { class: 'gmeta' }, t('nFiles', { n: line.files }))],
      {
        cls: 'unc',
        onclick: () => {
          setPref('tab', 'changes');
        },
        title: t('tipOpenChanges'),
      },
      gw,
    );
  const c = line.commit;
  return lineBox(
    [
      h('span', { class: 'gsub' }, c.subject),
      ...c.refs.map((ref) => graphRef(c.hash, ref)),
      h('span', { class: 'gmeta' }, c.author),
      h('span', { class: 'gmeta' }, fmtDate(c.at)),
      h('span', { class: 'gmeta mono' }, c.hash.slice(0, 7)),
    ],
    {
      cls: line.current ? 'cur' : '',
      onclick: () => void selectCommit(repo.path, c),
      title: `${c.hash.slice(0, 7)} · ${c.author} · ${fmtDate(c.at)}`,
    },
    gw,
  );
};

const lineBox = (children: Child[], { cls, onclick, title }: LineOptions, gw: number): HTMLElement =>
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

export const viewGraph = (repo: ReadableRepo): HTMLElement => {
  const v = graphTabView({ graph: S.graph, repo, branches: knownBranches(), remotes: S.graphRemotes });
  const root = h('div', { class: 'stack gfill' });
  if (v.type === 'loading') {
    root.append(muted(t('loading')));
    return root;
  }
  root.append(toolbar(repo, v), ...switchPrompt(repo));
  if (v.notice !== undefined) root.append(h('div', { class: 'notice warn' }, v.notice));

  if (drawn?.key !== v.layout.key) {
    const layout = layoutGraph(v.layout.rows, v.layout.head);
    drawn = { key: v.layout.key, layout, svg: renderGraphSvg(layout) };
  }
  const { layout, svg } = drawn;
  const gw = Math.min(layout.width, GRAPH_MAX_WIDTH);

  const svgBox = h('div', { class: 'gsvg', style: `width:${gw}px;height:${layout.height}px` }, svg);
  const more =
    v.hasMore &&
    h(
      'div',
      { class: 'gmore' },
      btn({ label: t('loadMore', { n: GRAPH_PAGE }), onclick: () => void loadGraph(repo.path, v.limit + GRAPH_PAGE) }),
    );
  root.append(
    h(
      'div',
      { class: 'gscroll', 'data-scroll': v.scrollKey },
      h('div', { class: 'ginner' }, svgBox, ...v.lines.map((line) => graphLine(line, repo, gw))),
      more,
    ),
  );
  return root;
};
