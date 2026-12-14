import { type ChangedFile, type ReadableRepo, type RepoStatus } from '../../protocol/protocol';

import { filterFiles } from '../../core/panel/listquery';
import { bulkTip, openOutcomeNotice } from '../../core/panel/present';
import {
  changeSections,
  discardable,
  discardDirPrompt,
  discardPrompt,
  discardRequests,
  historyShown,
  hasHistory,
  opensFile,
  sameFile,
  stageRequest,
  stageable,
} from '../../core/repo/changes';

import { previewDiff, openFile, noteError } from '../actions';
import { type Child, btn, h, rowBtn, muted } from '../dom';
import { fileList, fileViewToggle, remoteView } from '../file-list';
import { listTools, noMatch } from '../list-tools';
import { refreshRepo } from '../loaders';
import { call } from '../rpc';
import { section } from '../section';
import { t, S, dispatch, render } from '../state';

import { viewCommitBox } from './commit-box';
import { toggleHistory, viewHistory } from './history';

const isSelFile = (f: ChangedFile): boolean => sameFile(S.selFile, f);

const showDiff = (repo: RepoStatus, f: ChangedFile): void => {
  dispatch({ type: 'showDiff', file: { path: f.path, changeGroup: f.changeGroup } });
  void previewDiff(repo, { file: f.path, changeGroup: f.changeGroup });
};

const openDiff = async (repo: RepoStatus, f: ChangedFile, engine: 'native' | 'plugin'): Promise<void> => {
  const r = await call(
    'file.diff.open',
    {
      path: repo.path,
      file: f.path,
      changeGroup: f.changeGroup,
      engine,
    },
    { label: t('lblDiff') },
  );
  if (r) {
    dispatch({ type: 'notice', notice: openOutcomeNotice(r, repo.path, t) });
    render();
  }
};

const stageFiles = async (repo: RepoStatus, list: readonly ChangedFile[]): Promise<void> => {
  const { op, files } = stageRequest(list);
  const r = await call('file.stage', { path: repo.path, files, op }, { label: t('lblStage') });
  if (r && !r.ok) noteError('lblStage', r.error);
  await refreshRepo(repo.path);
};

const askDiscard = (f: ChangedFile): void => {
  dispatch({ type: 'discardAsk', file: { path: f.path, changeGroup: f.changeGroup } });
  render();
};

const askDiscardDir = (key: string, sectionKey: string): void => {
  dispatch({ type: 'discardAskDir', key, section: sectionKey });
  render();
};

const discardFiles = async (repo: RepoStatus, files: readonly ChangedFile[]): Promise<void> => {
  dispatch({ type: 'discardClear' });
  for (const { changeGroup, files: list } of discardRequests(files)) {
    const r = await call('file.discard', { path: repo.path, files: list, changeGroup }, { label: t('lblDiscard') });
    if (r && !r.ok) noteError('lblDiscard', r.error);
    if (r === undefined || !r.ok) break;
  }
  await refreshRepo(repo.path);
};

const confirmRow = (text: Child[], onDiscard: () => void, onCancel: () => void): HTMLElement =>
  h(
    'div',
    { class: 'confirm stack-confirm' },
    h('div', { class: 'confirm-text' }, ...text),
    h(
      'div',
      { class: 'hstack end' },
      btn({ label: t('lblDiscard'), onclick: onDiscard, cls: 'danger' }),
      btn({ label: t('cancel'), onclick: onCancel }),
    ),
  );

const viewDiscard = (repo: RepoStatus, f: ChangedFile): HTMLElement | undefined => {
  if (!sameFile(S.discard, f)) return undefined;
  return confirmRow(
    [t(discardPrompt(f), { file: f.path })],
    () => void discardFiles(repo, [f]),
    () => askDiscard(f),
  );
};

type DiscardScope = {
  readonly key: string;
  readonly open: string;
  readonly files: readonly ChangedFile[];
  readonly dir: string | undefined;
};

/** Discard for a folder (`dir`) or a whole section (`dir` undefined); `open` is the `S.closed` key of what holds the confirm. */
const bulkDiscardBtn = ({ key, open, files, dir }: DiscardScope): Child => {
  if (!files.some(discardable)) return false;
  const tip = dir === undefined ? 'tipDiscardAll' : 'tipDiscardFolder';
  return rowBtn(
    { icon: 'undo', title: t(tip), onclick: () => askDiscardDir(key, open), active: S.discardDir === key },
    'sum-btn',
  );
};

const viewDiscardDir = (repo: RepoStatus, { key, open, files, dir }: DiscardScope): HTMLElement | undefined => {
  const list = files.filter(discardable);
  if (S.discardDir !== key || list.length === 0) return undefined;
  return confirmRow(
    discardDirPrompt(list, dir).map(({ key: k, vars }) => h('span', { class: 'confirm-line' }, t(k, vars))),
    () => void discardFiles(repo, list),
    () => askDiscardDir(key, open),
  );
};

const bulkStageBtn = (repo: RepoStatus, files: readonly ChangedFile[], scope: 'folder' | 'all'): Child => {
  const list = stageable(files);
  if (list.length === 0) return false;
  const unstage = list[0]?.changeGroup === 'staged';
  const tip = bulkTip(unstage, scope);
  return rowBtn(
    { icon: unstage ? 'minus' : 'plus', title: t(tip), onclick: () => void stageFiles(repo, list) },
    'sum-btn',
  );
};

const clickChanged = (repo: RepoStatus, f: ChangedFile): void => {
  if (opensFile(f, S.clickOpens)) void openFile(repo, f);
  else showDiff(repo, f);
};

const fileActions = (repo: RepoStatus, f: ChangedFile): Child[] => {
  const histOpen = historyShown(S.hist, S.selFile, f);
  return [
    rowBtn({ icon: 'split', title: t('tipNativeDiff'), onclick: () => void openDiff(repo, f, 'native') }, 'act-btn'),
    opensFile(f, S.clickOpens)
      ? rowBtn({ icon: 'diff', title: t('tipShowDiff'), onclick: () => showDiff(repo, f) }, 'act-btn')
      : rowBtn({ icon: 'file', title: t('tipOpenFile'), onclick: () => void openFile(repo, f) }, 'act-btn'),
    hasHistory(f) &&
      rowBtn(
        { icon: 'history', title: t('tipHistory'), onclick: () => toggleHistory(repo, f), active: histOpen },
        'act-btn',
      ),
    discardable(f) &&
      rowBtn(
        { icon: 'undo', title: t('tipDiscard'), onclick: () => askDiscard(f), active: sameFile(S.discard, f) },
        'act-btn',
      ),
    f.changeGroup !== 'conflict' &&
      (f.changeGroup === 'staged'
        ? rowBtn({ icon: 'minus', title: t('tipUnstage'), onclick: () => void stageFiles(repo, [f]) }, 'act-btn')
        : rowBtn({ icon: 'plus', title: t('tipStage'), onclick: () => void stageFiles(repo, [f]) }, 'act-btn')),
  ];
};

export const viewChanges = (repo: ReadableRepo): HTMLElement => {
  return h(
    'div',
    { class: 'stack' },
    viewCommitBox(repo),
    ...[remoteView(S.files, ({ files, total }) => changesList(repo, files, total))].flat(),
  );
};

const changesList = (repo: RepoStatus, files: readonly ChangedFile[], total: number): Node[] => {
  if (files.length === 0) return [muted(t('noChanges'))];
  const nodes: Node[] = [
    h('div', { class: 'hstack between' }, h('b', {}, t('nFiles', { n: files.length })), fileViewToggle()),
    listTools('changes'),
  ];
  const sections = changeSections(filterFiles(files, S.query.changes), S.changesLayout, S.sort.changes);
  if (sections.length === 0) nodes.push(noMatch('changes'));
  for (const { key, title, items } of sections) {
    const scope = `${repo.path}:${key}`;
    const dirKey = (dir: string): string => `${scope}:${dir}`;
    const body = document.createDocumentFragment();
    const all = viewDiscardDir(repo, { key: dirKey(''), open: 'g:' + key, files: items, dir: undefined });
    if (all) body.append(all);
    body.append(
      fileList(items, {
        scope,
        isSelected: isSelFile,
        onSelect: (f) => clickChanged(repo, f),
        actions: (f) => fileActions(repo, f),
        below: (f) => viewDiscard(repo, f) ?? viewHistory(repo, f),
        dirActions: (files, dir) => [
          bulkDiscardBtn({ key: dirKey(dir), open: `t:${scope}:${dir}`, files, dir }),
          bulkStageBtn(repo, files, 'folder'),
        ],
        dirBelow: (files, dir) => viewDiscardDir(repo, { key: dirKey(dir), open: `t:${scope}:${dir}`, files, dir }),
      }),
    );
    nodes.push(
      section({
        key: 'g:' + key,
        title: t(title),
        content: body,
        count: items.length,
        extra: [
          bulkDiscardBtn({ key: dirKey(''), open: 'g:' + key, files: items, dir: undefined }),
          bulkStageBtn(repo, items, 'all'),
        ],
      }),
    );
  }
  if (total > files.length) nodes.push(muted(t('filesCapped', { n: files.length, total })));
  return nodes;
};
