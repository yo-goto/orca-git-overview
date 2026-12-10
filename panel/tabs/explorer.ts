import { explorerFiles, folderCodes, type ExplorerFile } from '../../shared/explorer';
import { buildTree, type TreeNode } from '../../shared/filetree';
import { type RepoStatus } from '../../src/protocol';
import { t, S } from '../state';
import { h, muted } from '../dom';
import { codedDirTitle } from '../file-icons';
import { type DirLook, treeNodes, treeCapped } from '../file-list';
import { bookmarkBtn, explorerRow } from '../explorer-row';

export function viewExplorer(repo: RepoStatus): HTMLElement {
  if (!S.tree) return muted(t('loading'));
  const files = explorerFiles(S.tree.paths, S.files);
  const codes = folderCodes(files);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    return {
      open: false,
      title: codedDirTitle(name, codes.get(path.slice(0, -1))),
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
    treeCapped(S.tree),
  );
}
