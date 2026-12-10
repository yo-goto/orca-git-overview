import { splitMessage } from '../../core/graph/layout';
import { closeCommit, selectCommitFile, type CommitDetail, type OpenCommit } from '../../core/graph/state';
import { assertNever } from '../never';
import { type FileEntry, type GraphCommit, type RepoStatus } from '../../protocol/protocol';
import { t, type GraphState, S, render } from '../state';
import { h, iconBtn, muted } from '../dom';
import { section } from '../section';
import { fmtDate } from '../format';
import { fileList, fileViewToggle } from '../file-list';
import { previewDiff } from '../actions';

function showGraphFile(repo: RepoStatus, open: OpenCommit, f: FileEntry): void {
  if (S.graph) S.graph = selectCommitFile(S.graph, open.hash, f);
  void previewDiff(repo, {
    file: f.path,
    group: 'unstaged',
    hash: open.hash,
    ...(f.origPath ? { origFile: f.origPath } : {}),
  });
}

export function refChip(r: GraphCommit['refs'][number]): HTMLElement {
  return h('span', { class: `ref ${r.kind}` + (r.current ? ' cur' : ''), title: r.name }, r.name);
}

export function viewCommitDetail(repo: RepoStatus, G: GraphState, open: OpenCommit): HTMLElement {
  const c = G.commits.find((x) => x.hash === open.hash);
  const box = h('div', { class: 'diffbox' });
  if (!c) return box;
  box.append(
    h(
      'div',
      { class: 'row between' },
      h('b', {}, c.hash.slice(0, 10)),
      iconBtn('close', t('tipCloseDetail'), () => {
        if (S.graph) S.graph = closeCommit(S.graph);
        render();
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
}

function commitBody(repo: RepoStatus, open: OpenCommit, detail: CommitDetail): Node[] {
  // Messaggio compresso: la prima riga è l'intestazione, il resto si apre a richiesta.
  const { subject, rest } = splitMessage(detail.body);
  return [
    rest
      ? section('cmsg', subject, h('pre', { class: 'cmsg' }, rest), false)
      : h('div', { class: 'cmsg-one' }, subject),
    h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: detail.files.length })), fileViewToggle()),
    fileList(
      detail.files,
      `c:${open.hash}`,
      (f) => open.fileSel === f,
      (f) => showGraphFile(repo, open, f),
    ),
  ];
}
