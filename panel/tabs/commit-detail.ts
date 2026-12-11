import { type FileEntry, type GraphCommit, type RepoStatus } from '../../protocol/protocol';

import { splitMessage } from '../../core/graph/layout';
import { type CommitDetail, type OpenCommit } from '../../core/graph/state';

import { previewDiff } from '../actions';
import { h, iconBtn, muted } from '../dom';
import { fileList, fileViewToggle } from '../file-list';
import { fmtDate } from '../format';
import { assertNever } from '../never';
import { section } from '../section';
import { t, type GraphView, dispatch, render } from '../state';

const showGraphFile = (repo: RepoStatus, open: OpenCommit, f: FileEntry): void => {
  dispatch({ type: 'commitFile', hash: open.hash, file: f });
  void previewDiff(repo, {
    file: f.path,
    group: 'unstaged',
    hash: open.hash,
    ...(f.origPath !== undefined ? { origFile: f.origPath } : {}),
  });
};

export const refChip = (r: GraphCommit['refs'][number]): HTMLElement => {
  return h('span', { class: `ref ${r.kind}` + (r.current === true ? ' cur' : ''), title: r.name }, r.name);
};

export const viewCommitDetail = (repo: RepoStatus, G: GraphView, open: OpenCommit): HTMLElement => {
  const c = G.commits.find((x) => x.hash === open.hash);
  const box = h('div', { class: 'diffbox' });
  if (!c) return box;
  box.append(
    h(
      'div',
      { class: 'row between' },
      h('b', {}, c.hash.slice(0, 10)),
      iconBtn({
        icon: 'close',
        title: t('tipCloseDetail'),
        onclick: () => {
          dispatch({ type: 'commitClose' });
          render();
        },
      }),
    ),
    muted(`${c.author} · ${fmtDate(c.at)}`),
  );
  if (c.refs.length) box.append(h('div', { class: 'row wrap' }, ...c.refs.map(refChip)));
  const { detail } = open;
  switch (detail.type) {
    case 'loading':
      box.append(muted(t('loadingCommit')));
      break;
    case 'failed':
      box.append(muted(detail.message));
      break;
    case 'ready':
      box.append(...commitBody(repo, open, detail.value));
      break;
    default:
      assertNever(detail);
  }
  return box;
};

const commitBody = (repo: RepoStatus, open: OpenCommit, detail: CommitDetail): Node[] => {
  // Collapsed message: the first line is the heading, the rest opens on request.
  const { subject, rest } = splitMessage(detail.body);
  return [
    rest
      ? section({ key: 'cmsg', title: subject, content: h('pre', { class: 'cmsg' }, rest), openByDefault: false })
      : h('div', { class: 'cmsg-one' }, subject),
    h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: detail.files.length })), fileViewToggle()),
    fileList(detail.files, {
      scope: `c:${open.hash}`,
      isSelected: (f) => open.fileSel === f,
      onSelect: (f) => showGraphFile(repo, open, f),
    }),
  ];
};
