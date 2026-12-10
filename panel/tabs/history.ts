import { historyShown } from '../../core/repo/changes';
import { type ChangedFile, type FileCommit, type RepoStatus } from '../../protocol/protocol';
import { req } from '../rpc';
import { t, S, msg, render } from '../state';
import { h, iconBtn, muted } from '../dom';
import { fmtDate } from '../format';
import { previewDiff } from '../actions';

async function loadHistory(repoPath: string, file: string): Promise<void> {
  S.hist = { file, commits: [], truncated: false, sel: null, note: t('loadingHistory') };
  render();
  const current = () => (S.hist?.file === file ? S.hist : null);
  try {
    const a = await req('file.log', { path: repoPath, file });
    const hist = current();
    if (!hist) return;
    hist.commits = a.commits;
    hist.truncated = a.truncated;
    hist.note = a.commits.length ? '' : t('noFileCommits');
  } catch (e) {
    const hist = current();
    if (hist) hist.note = t('historyErr', { msg: msg(e) });
  }
  render();
}

function showCommitDiff(repo: RepoStatus, c: FileCommit): void {
  if (S.hist) S.hist.sel = c.hash;
  void previewDiff(repo, { file: c.path, group: 'unstaged', hash: c.hash });
}

export function toggleHistory(repo: RepoStatus, f: ChangedFile): void {
  if (historyShown(S.hist, S.selFile, f)) {
    S.hist = null;
    render();
    return;
  }
  S.selFile = { path: f.path, group: f.group };
  void loadHistory(repo.path, f.path);
}

export function viewHistory(repo: RepoStatus, f: ChangedFile): HTMLElement | null {
  const H = S.hist;
  if (!H || !historyShown(H, S.selFile, f)) return null;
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
  if (H.note) box.append(muted(H.note));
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
    if (H.truncated) box.append(muted(t('first200')));
  }
  return box;
}
