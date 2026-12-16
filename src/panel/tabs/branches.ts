import { type Branch, type RepoStatus } from '../../protocol/protocol';

import { elapsedSince, elapsedText } from '../../core/panel/elapsed';
import { graphFilter } from '../../core/panel/graph-tab';
import { isShownBranch } from '../../core/panel/present';

import { h, muted, rowBtn } from '../dom';
import { remoteView } from '../file-list';
import { fmtDate } from '../format';
import { loadGraph } from '../loaders';
import { setPref } from '../persist';
import { section } from '../section';
import { t, GRAPH_PAGE, S, dispatch } from '../state';
import { switchPrompt } from '../switch';

const showInGraphBtn = (repo: RepoStatus, b: Branch): HTMLElement => {
  const button = rowBtn(
    { icon: 'gitGraph', title: t('tipShowInGraph'), onclick: () => showInGraph(repo, b) },
    'act-btn',
  );
  button.dataset.key = `show-in-graph:${graphFilter(b)}`;
  return button;
};

const showInGraph = (repo: RepoStatus, b: Branch): void => {
  setPref('tab', 'graph');
  void loadGraph(repo.path, GRAPH_PAGE, graphFilter(b));
};

const branchRow = (repo: RepoStatus, now: number, b: Branch): HTMLElement => {
  const tg = S.target;
  const cur = isShownBranch(b, tg);
  return h(
    'div',
    {
      class: 'row' + (cur ? ' cur' : ''),
      ...(b.at === undefined ? {} : { title: fmtDate(b.at) }),
      onclick: () => {
        dispatch({ type: 'target', branch: b.current ? undefined : b });
      },
    },
    h('div', { class: 'title frow' }, h('span', { class: 'fname bname' }, b.name), showInGraphBtn(repo, b)),
    h(
      'div',
      { class: 'desc' },
      [b.current ? t('current') : '', b.track, b.at === undefined ? '' : elapsedText(elapsedSince(now, b.at), t)]
        .filter(Boolean)
        .join(' · '),
    ),
  );
};

export const viewBranches = (repo: RepoStatus): HTMLElement => {
  return remoteView(S.branches, (branches) => branchList(repo, branches));
};

const branchList = (repo: RepoStatus, branches: readonly Branch[]): HTMLElement => {
  const local = branches.filter((b) => !b.remote);
  const remote = branches.filter((b) => b.remote);
  const now = Date.now();
  return h(
    'div',
    { class: 'stack' },
    ...switchPrompt(repo),
    section({
      key: 'b:local',
      title: t('localBranches'),
      content: h('div', { class: 'list' }, ...local.map((b) => branchRow(repo, now, b))),
      count: local.length,
    }),
    section({
      key: 'b:remote',
      title: t('remoteBranches'),
      content: h('div', { class: 'list' }, ...remote.map((b) => branchRow(repo, now, b))),
      openByDefault: false,
      count: remote.length,
    }),
    muted(t('remotesHint')),
  );
};
