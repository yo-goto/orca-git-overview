import { type RepoStatus } from '../../protocol/protocol';

import { filterDirs, filterFiles, sortFiles } from '../../core/panel/listquery';
import { explorerFiles, folderCodes, type ExplorerFile } from '../../core/repo/explorer';
import { buildTree, type TreeNode } from '../../core/repo/filetree';

import { h } from '../dom';
import { addEntryBtn, entryMenu } from '../entry-menu';
import { bookmarkBtn, explorerRow } from '../explorer-row';
import { codedDirTitle } from '../file-icons';
import { type DirLook, remoteView, treeNodes, treeCapped } from '../file-list';
import { listTools, noMatch, searchScope } from '../list-tools';
import { changedFiles, S, type FileTree } from '../state';

export const viewExplorer = (repo: RepoStatus): HTMLElement => {
  return remoteView(S.tree, (tree) => explorerList(repo, tree));
};

const explorerList = (repo: RepoStatus, tree: FileTree): HTMLElement => {
  const files = explorerFiles(tree.paths, changedFiles());
  const codes = folderCodes(files);
  const query = S.query.explorer;
  const shown = sortFiles(filterFiles(files, query), S.sort.explorer);
  const dirs = filterDirs(tree.dirs, query);
  const look = (_: TreeNode<ExplorerFile>, name: string, path: string): DirLook => {
    return {
      open: !!query.trim(),
      title: codedDirTitle(name, codes.get(path.slice(0, -1))),
      extra: [addEntryBtn(repo, path), bookmarkBtn(repo, path, 'sum-btn')],
      menu: entryMenu(repo, path),
    };
  };
  return h(
    'div',
    { class: 'stack' },
    listTools('explorer'),
    shown.length || dirs.length || !query.trim()
      ? h(
          'div',
          { class: 'list', oncontextmenu: entryMenu(repo, '') },
          ...treeNodes(buildTree(shown, dirs), {
            scope: searchScope('explorer', `${repo.path}:explorer`),
            row: (f) => [explorerRow(repo, f)],
            look,
          }),
        )
      : noMatch('explorer'),
    treeCapped(tree),
  );
};
