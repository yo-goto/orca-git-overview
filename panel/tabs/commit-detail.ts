import { splitMessage } from '../../shared/graph';
import { closeCommit } from '../../shared/graphstate';
import { type FileEntry, type GraphCommit, type RepoStatus } from '../../src/protocol';
import { t, type GraphState, S, render } from '../state';
import { h, iconBtn, muted } from '../dom';
import { section } from '../section';
import { fmtDate } from '../format';
import { fileList, fileViewToggle } from '../file-list';
import { previewDiff } from '../actions';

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

export function refChip(r: GraphCommit['refs'][number]): HTMLElement {
  return h('span', { class: `ref ${r.kind}` + (r.current ? ' cur' : ''), title: r.name }, r.name);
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
    muted(`${c.author} · ${fmtDate(c.at)}`),
  );
  if (c.refs.length) box.append(h('div', { class: 'row wrap' }, ...c.refs.map(refChip)));
  if (G.note) box.append(muted(G.note));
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
