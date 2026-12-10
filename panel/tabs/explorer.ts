import { explorerFiles, folderCodes, type ExplorerFile } from '../../shared/explorer';
import { buildTree, type TreeNode } from '../../shared/filetree';
import { type RepoStatus } from '../../src/protocol';
import { t, S } from '../state';
import { h } from '../dom';
import { stCls, dirTitle } from '../file-icons';
import { type DirLook, treeNodes } from '../file-list';
import { bookmarkBtn, explorerRow } from '../explorer-row';

export function viewExplorer(repo: RepoStatus): HTMLElement {
  if (!S.tree) return h('div', { class: 'muted' }, t('loading'));
  const files = explorerFiles(S.tree.paths, S.files);
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    const code = codes.get(path.slice(0, -1));
    return {
      open: false,
      title: dirTitle(name, code ? h('span', { class: stCls(code) }, name) : name),
      extra: [bookmarkBtn(repo, path, 'sum-btn')],
    };
  };
  return h(
    'div',
    { class: 'stack' },
    h(
      'div',
      { class: 'list' },
      ...treeNodes(buildTree(files), `${repo.path}:explorer`, (f) => [explorerRow(repo, f)], look),
    ),
    S.tree.total > S.tree.paths.length &&
      h('div', { class: 'muted' }, t('treeCapped', { n: S.tree.paths.length, total: S.tree.total })),
  );
}
