import {
  changeSections,
  historyShown,
  hasHistory,
  opensFile,
  sameFile,
  stageRequest,
  stageable,
} from '../../shared/changes';
import { filterFiles } from '../../shared/listquery';
import { bulkTip, openNote, openFailureKey } from '../../shared/present';
import { type ChangedFile, type RepoStatus } from '../../src/protocol';
import { call } from '../rpc';
import { t, S, render } from '../state';
import { type Child, h, rowBtn, muted } from '../dom';
import { section } from '../section';
import { fileList, fileViewToggle, remoteView } from '../file-list';
import { previewDiff, openFile, noteError } from '../actions';
import { refresh } from '../loaders';
import { listTools, noMatch } from '../list-tools';
import { viewCommitBox } from './commit-box';
import { toggleHistory, viewHistory } from './history';

const isSelFile = (f: ChangedFile): boolean => sameFile(S.selFile, f);

function showDiff(repo: RepoStatus, f: ChangedFile): void {
  S.selFile = { path: f.path, group: f.group };
  if (S.hist?.file !== f.path) S.hist = null;
  void previewDiff(repo, { file: f.path, group: f.group });
}

async function openDiff(repo: RepoStatus, f: ChangedFile, engine: 'native' | 'plugin'): Promise<void> {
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

async function stageFiles(repo: RepoStatus, list: ChangedFile[]): Promise<void> {
  const { op, files } = stageRequest(list);
  const r = await call(t('lblStage'), 'file.stage', { path: repo.path, files, op });
  if (r?.error) noteError('lblStage', r.error);
  await refresh();
}

function bulkStageBtn(repo: RepoStatus, files: ChangedFile[], scope: 'folder' | 'all'): Child {
  const list = stageable(files);
  if (list.length === 0) return false;
  const unstage = list[0]?.group === 'staged';
  const tip = bulkTip(unstage, scope);
  return rowBtn(unstage ? 'minus' : 'plus', t(tip), () => void stageFiles(repo, list), 'sum-btn');
}

function clickChanged(repo: RepoStatus, f: ChangedFile): void {
  if (opensFile(f, S.clickOpens)) void openFile(repo, f);
  else showDiff(repo, f);
}

function fileActions(repo: RepoStatus, f: ChangedFile): Child[] {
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

export function viewChanges(repo: RepoStatus): HTMLElement {
  return h(
    'div',
    { class: 'stack' },
    viewCommitBox(repo),
    ...[remoteView(S.files, ({ files, total }) => changesList(repo, files, total))].flat(),
  );
}

function changesList(repo: RepoStatus, files: ChangedFile[], total: number): Node[] {
  if (files.length === 0) return [muted(t('noChanges'))];
  const nodes: Node[] = [
    h('div', { class: 'row between' }, h('b', {}, t('nFiles', { n: files.length })), fileViewToggle()),
    listTools('changes'),
  ];
  const sections = changeSections(filterFiles(files, S.query.changes), S.changesLayout, S.sort.changes);
  if (sections.length === 0) nodes.push(noMatch('changes'));
  for (const { key, title, items } of sections) {
    nodes.push(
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
  if (total > files.length) nodes.push(muted(t('filesCapped', { n: files.length, total })));
  return nodes;
}
