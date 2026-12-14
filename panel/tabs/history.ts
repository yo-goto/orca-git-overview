import { type ChangedFile, type FileCommit, type RepoStatus } from '../../protocol/protocol';

import { historyShown } from '../../core/repo/changes';

import { previewDiff } from '../actions';
import { h, iconBtn, muted } from '../dom';
import { fmtDate } from '../format';
import { req } from '../rpc';
import { t, S, dispatch, msg, render } from '../state';

const loadHistory = async (repoPath: string, file: string): Promise<void> => {
  dispatch({ type: 'historyOpen', file, notice: t('loadingHistory') });
  const load = S.hist?.load ?? 0;
  render();
  try {
    const a = await req('file.log', { path: repoPath, file });
    if (S.hist?.load !== load) return;
    const notice = a.commits.length ? '' : t('noFileCommits');
    dispatch({ type: 'historyLoaded', load, commits: a.commits, truncated: a.truncated, notice });
  } catch (e) {
    dispatch({ type: 'historyFailed', load, notice: t('historyErr', { msg: msg(e) }) });
  }
  render();
};

const showCommitDiff = (repo: RepoStatus, c: FileCommit): void => {
  dispatch({ type: 'historyCommit', hash: c.hash });
  void previewDiff(repo, { file: c.path, changeGroup: 'unstaged', hash: c.hash });
};

export const toggleHistory = (repo: RepoStatus, f: ChangedFile): void => {
  if (historyShown(S.hist, S.selFile, f)) {
    dispatch({ type: 'historyClose' });
    render();
    return;
  }
  dispatch({ type: 'selectFile', file: { path: f.path, changeGroup: f.changeGroup } });
  void loadHistory(repo.path, f.path);
};

export const viewHistory = (repo: RepoStatus, f: ChangedFile): HTMLElement | undefined => {
  const H = S.hist;
  if (!H || !historyShown(H, S.selFile, f)) return undefined;
  const box = h('div', { class: 'diffbox inline-hist' });
  box.append(
    h(
      'div',
      { class: 'hstack between' },
      h('b', { class: 'trunc' }, t('historyOf', { file: f.path })),
      iconBtn({
        icon: 'close',
        title: t('tipCloseHistory'),
        onclick: () => {
          dispatch({ type: 'historyClose' });
          render();
        },
      }),
    ),
  );
  if (H.notice) box.append(muted(H.notice));
  if (H.commits.length) {
    box.append(
      h(
        'div',
        { class: 'list histlist' },
        ...H.commits.map((c) =>
          h(
            'div',
            {
              class: 'row' + (c.hash === H.sel ? ' cur' : ''),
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
};
