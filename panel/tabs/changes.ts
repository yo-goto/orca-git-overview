import {
  changeSections,
  changesPlaceholder,
  historyShown,
  hasHistory,
  opensFile,
  sameFile,
  stageRequest,
  stageable,
} from '../../shared/changes';
import { bulkTip, canCommit, isCommitShortcut, openNote, openFailureKey } from '../../shared/present';
import { type ChangedFile, type FileCommit, type RepoStatus } from '../../src/protocol';
import { req, call } from '../rpc';
import { t, S, msg, render } from '../state';
import { type Child, h, iconBtn, rowBtn } from '../dom';
import { section } from '../section';
import { fmtDate } from '../format';
import { fileList, fileViewToggle } from '../file-list';
import { previewDiff, openFile } from '../file-actions';
import { refresh } from '../loaders';

export const isSelFile = (f: ChangedFile): boolean => sameFile(S.selFile, f);

export function showDiff(repo: RepoStatus, f: ChangedFile): void {
  S.selFile = { path: f.path, group: f.group };
  if (S.hist?.file !== f.path) S.hist = null;
  void previewDiff(repo, { file: f.path, group: f.group });
}

export async function loadHistory(repoPath: string, file: string): Promise<void> {
  S.hist = { file, commits: [], truncated: false, sel: null, note: t('loadingHistory') };
  render();
  try {
    const a = await req('file.log', { path: repoPath, file });
    if (S.hist?.file !== file) return;
    S.hist.commits = a.commits;
    S.hist.truncated = a.truncated;
    S.hist.note = a.commits.length ? '' : t('noFileCommits');
  } catch (e) {
    if (S.hist?.file === file) S.hist.note = t('historyErr', { msg: msg(e) });
  }
  render();
}

export function showCommitDiff(repo: RepoStatus, c: FileCommit): void {
  if (S.hist) S.hist.sel = c.hash;
  void previewDiff(repo, { file: c.path, group: 'unstaged', hash: c.hash });
}

export async function openDiff(repo: RepoStatus, f: ChangedFile, engine: 'native' | 'plugin'): Promise<void> {
  const r = await call(t('lblDiff'), 'file.diff.open', {
    path: repo.path,
    file: f.path,
    group: f.group,
    engine,
  });
  if (r) {
    S.note = openNote(r.opened, openFailureKey(r.reason), repo.path, t);
    render();
  }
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

export async function stageFiles(repo: RepoStatus, list: ChangedFile[]): Promise<void> {
  const { op, files } = stageRequest(list);
  const r = await call(t('lblStage'), 'file.stage', { path: repo.path, files, op });
  if (r?.error) S.note = `${t('lblStage')}: ${r.error}`;
  await refresh();
}

export function bulkStageBtn(repo: RepoStatus, files: ChangedFile[], scope: 'folder' | 'all'): Child {
  const list = stageable(files);
  if (list.length === 0) return false;
  const unstage = list[0].group === 'staged';
  const tip = bulkTip(unstage, scope);
  return rowBtn(unstage ? 'minus' : 'plus', t(tip), () => void stageFiles(repo, list), 'sum-btn');
}

export function clickChanged(repo: RepoStatus, f: ChangedFile): void {
  if (opensFile(f, S.clickOpens)) void openFile(repo, f);
  else showDiff(repo, f);
}

export function fileActions(repo: RepoStatus, f: ChangedFile): Child[] {
  const histOpen = historyShown(S.hist, S.selFile, f);
  return [
    rowBtn('split', t('tipNativeDiff'), () => void openDiff(repo, f, 'native'), 'act-btn'),
    opensFile(f, S.clickOpens)
      ? rowBtn('diff', t('tipShowDiff'), () => showDiff(repo, f), 'act-btn')
      : rowBtn('file', t('tipOpenFile'), () => void openFile(repo, f), 'act-btn'),
    hasHistory(f) && rowBtn('history', t('tipHistory'), () => toggleHistory(repo, f), 'act-btn', histOpen),
    f.group !== 'conflict' &&
      (f.group === 'staged'
        ? rowBtn('minus', t('tipUnstage'), () => void stageFiles(repo, [f]), 'act-btn')
        : rowBtn('plus', t('tipStage'), () => void stageFiles(repo, [f]), 'act-btn')),
  ];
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
  if (H.note) box.append(h('div', { class: 'muted' }, H.note));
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
    if (H.truncated) box.append(h('div', { class: 'muted' }, t('first200')));
  }
  return box;
}

export async function doCommit(repo: RepoStatus): Promise<void> {
  const message = S.commitMsg.get(repo.path) ?? '';
  if (!message.trim()) {
    S.note = t('commitEmpty');
    render();
    return;
  }
  S.committing = true;
  render();
  const r = await call(t('lblCommit'), 'repo.commit', { path: repo.path, message }, 130_000);
  S.committing = false;
  if (r?.error) S.note = `${t('lblCommit')}: ${r.error}`;
  else if (r) S.commitMsg.delete(repo.path);
  await refresh();
}

export function viewCommitBox(repo: RepoStatus): HTMLElement {
  const nothing = repo.staged === 0;
  const box = h('textarea', {
    id: 'commit-msg',
    class: 'commit-msg',
    rows: 2,
    placeholder: t('commitPlaceholder'),
    disabled: S.committing,
    oninput: (e: Event) => S.commitMsg.set(repo.path, (e.target as HTMLTextAreaElement).value),
    onkeydown: (e: KeyboardEvent) => {
      if (!isCommitShortcut(e)) return;
      e.preventDefault();
      if (canCommit(repo.staged, S.committing)) void doCommit(repo);
    },
  });
  box.value = S.commitMsg.get(repo.path) ?? '';
  const prev = document.getElementById('commit-msg');
  if (prev?.style.height) S.commitHeight = prev.style.height;
  box.style.height = S.commitHeight;
  return h(
    'div',
    { class: 'stack commit-box' },
    box,
    h(
      'button',
      {
        class: 'btn primary',
        disabled: !canCommit(repo.staged, S.committing),
        title: nothing ? t('tipCommitNothing') : undefined,
        onclick: () => void doCommit(repo),
      },
      S.committing ? t('commitRunning') : t('lblCommit'),
    ),
  );
}

export function viewChanges(repo: RepoStatus): HTMLElement {
  const root = h('div', { class: 'stack' }, viewCommitBox(repo));
  const placeholder = changesPlaceholder(S.filesLoading, S.files.length);
  if (placeholder) root.append(h('div', { class: 'muted' }, t(placeholder)));
  else
    root.append(h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: S.files.length })), fileViewToggle()));
  for (const { key, title, items } of changeSections(S.files, S.changesLayout)) {
    root.append(
      section(
        'g:' + key,
        t(title),
        fileList(
          items,
          `${repo.path}:${key}`,
          isSelFile,
          (f) => clickChanged(repo, f),
          (f) => fileActions(repo, f),
          (f) => viewHistory(repo, f),
          (files) => [bulkStageBtn(repo, files, 'folder')],
        ),
        true,
        items.length,
        [bulkStageBtn(repo, items, 'all')],
      ),
    );
  }
  if (S.filesTotal > S.files.length)
    root.append(h('div', { class: 'muted' }, t('filesCapped', { n: S.files.length, total: S.filesTotal })));
  return root;
}
