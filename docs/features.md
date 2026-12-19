# Features

[← README](../README.md)

The panel has a header and up to three panes: **Repositories**, **Details** (the selected repository,
with the Explorer, Bookmarks, Changes, Branches and Graph tabs) and **Commit** (the commit picked in the
graph).


## Repositories

- A row shows the repository's branch (or `detached HEAD`), or why git cannot read it.
- A row counts staged, modified, untracked and conflicted files.
- A row shows the commits ahead of and behind the upstream, or `no upstream`.
- A row shows the number of stashes.
- In the flat list, and within a folder group, the repositories with the most changes come first.
- **Only with changes** hides the clean repositories.
- Repositories are grouped by folder. A chain of folders with a single child is one group, such as `projects/app/.worktrees`.
- In the tree, a repository inside another repository's folder is shown under that repository's row. The root repository is the exception.
- A folder group shows how many of its repositories have changes.
- A folder group can be collapsed.
- A button switches between the folder tree and a flat list.
- The eye button of a repository hides it. The eye button of a folder hides the repositories in it.
- A hidden repository is left out of the list, the header counts and Fetch.
- A button with the number of hidden repositories shows them again, so they can be restored.
- Hidden repositories stay hidden after the panel reloads.
- The list of skipped repositories can be dismissed. A warning button with their number opens it again,
  and it comes back by itself when a repository is skipped that you have not dismissed, or for a new reason.

## Header and status bar

- The header counts the repositories, and the ones that git cannot read or that have conflicts.
- **Refresh all repos** scans the folder again.
- **Fetch** runs `git fetch` in every repository that is not hidden, without tags.
- The result of Fetch has one line per repository. It goes away by itself only when every repository succeeded.
- The panel scans again when the Orca workspaces change.
- With `refreshSeconds` set, the panel also scans again at that interval, while it is shown.
- Orca keeps the panel while another sidebar tab is shown. Coming back shows it as it was left and scans again. Orca keeps
  only a few hidden panels, so it may load from the start.
- The Orca status bar shows how many repositories are unreadable, in conflict, changed or behind.
- The status bar is updated every 120 seconds, also while the panel is closed.

## Panes and tabs

- A pane can be collapsed with its header.
- The splitter between two panes resizes them, by dragging or with the arrow keys.
- The panel reopens with the same repository, tab, pane sizes and collapsed sections.
- **Refresh this repo** in the Details header reads only the selected repository.
- A button in the Details header opens the repository's workspace in Orca.
- On a narrow panel the tabs show only their icons. Hovering one shows its name.
- A tab can be dragged onto another to reorder them. A vertical marker shows where it will land.
- **Alt+Left/Right** moves the focused tab.
- The tab order is the same for every repository and survives panel reloads.
- A list that fails to load shows the reason in its place.

## Changes

- Files are grouped into Conflicts, Staged and Changes. With `changesLayout` set to `split`, untracked files have a section of their own.
- Each file has a status letter.
- The list can be flat or a tree.
- Clicking a file opens its diff in an editor tab. With `changesClick` set to `open`, it opens the file instead (a deleted file still opens its diff).
- Hovering a file offers the native Orca diff, and opening the file (or its diff, when a click opens the file).
- Hovering a file that is not untracked offers its history, under the row.
- Hovering a file offers stage (`+`) or unstage (`-`). Conflicted files have neither.
- Hovering a folder or a section header offers the same for all of its files, conflicts left out.
- Hovering an unstaged or untracked file offers discard. So does a folder or a section that holds one.
- Discard asks first, under the row, or at the top of the folder or section with the number of files.
- Discarding an unstaged change brings back the staged (or committed) content.
- Discarding an untracked file deletes it.
- The star on a file or folder bookmarks it, as in the Explorer. The star of a bookmarked path stays visible.
- **Only bookmarked**, next to the path search, lists the changes of bookmarked files and of files under bookmarked folders. It works with the path search, and is remembered.
- While filtered, the folder and section buttons act on the listed files only.
- When the filter hides staged files, a line under **Commit** says they are committed too.

## Commit

- The message box at the top of Changes commits the staged files, with the **Commit** button or ⌘/Ctrl+Enter.
- With nothing staged or an empty message, nothing is committed and the panel says why.
- The button is disabled from the click until the repository has been read again.
- The draft message is kept per repository until a commit succeeds.
- A refused commit (by a hook, for example) shows the reason.
- **Undo Commit** asks first, then removes the last commit and leaves its changes staged (`git reset --soft`).
- Undo Commit warns when the commit may already be pushed.
- Undo Commit puts the commit message back in the message box if the box is empty.
- The first commit and merge commits cannot be undone.

## Diff

- A diff opens in an editor tab named after the file (`<file name>.gitdiff`), for working-tree changes, commits and file history.
- Opening the same file name again reuses the tab. With `diffTabs` set to `single`, every diff reuses `preview.gitdiff`.
- The diff shows the two versions side by side (split) or in one column (unified).
- With `diffLayout` set to `auto`, it is split only when the tab is wide enough, and switches as the tab is resized.
- The **Split** / **Unified** buttons in the tab header switch the open tab.
- A markdown file (`.md`, `.markdown`) also has **Text** / **Rendered** buttons. Rendered shows the old version on the left and the new one on the right (one above the other in a narrow tab), with mermaid diagrams and tables drawn and the changed blocks marked.
- Rendered keeps each changed block, one block around it and the heading above it, and folds the rest. **Show all** opens the whole document.
- Of the HTML in the document, Rendered shows only tables (without attributes other than the spans) and the alt text of images. It loads no image and follows no link. A diff cut at 400 KB cannot be rendered.

## File history

- It lists the commits that touched the file, following renames.
- Picking a commit opens the diff of the file in that commit.

## Branches

- Local branches and remote branches are listed. The remote ones start collapsed.
- Picking a branch asks before switching to it.
- The button on a row opens the Graph tab with the history of that branch.
- Switching is never forced: when git refuses, the panel shows why.
- Switching to a remote branch creates a local branch that tracks it.

## Graph

- The commit graph has lanes, and branch and tag labels on the commits.
- It shows the history of the current branch at first. A selector shows one local branch or all branches. A remote branch is shown from the Branches tab.
- Clicking a branch label asks before switching to that branch.
- With all branches shown, the **Remotes** checkbox includes or leaves out the remote ones.
- Uncommitted changes are a row on top, which opens the Changes tab.
- **Load 300 more** extends the list.
- Picking a commit opens the Commit pane with its author, date, message and files. The message after its first line opens on request.
- Clicking a file of the commit opens its diff at that commit.

## Explorer

- The tracked and untracked files of the repository are shown as a tree. Ignored and deleted files are left out.
- Empty folders are shown.
- Folders start collapsed.
- Changed files have the status colors and letters of the Changes tab. A folder takes the color of the strongest change inside it.
- A file with staged changes has an `S` before its status letter, dimmed when more changes are not staged.
- Clicking a file opens it.
- Hovering a file or folder offers stage (`+`) and unstage (`-`) for the changes in it, deletions included and conflicts left out.
- While the list is filtered by path, a folder button acts on the matching changes only.
- Hovering a file offers **Send to agent**, which types the file's path into an agent terminal.
- Hovering a file offers **Reveal in Orca's Explorer**.
- **Reveal in Finder** in the context menu of a file, a folder or the empty area of the list (the repository) selects it in Finder. macOS only.
- Dragging a file gives its path (an `@` mention inside the workspace).
- A new file or folder can be created from the context menu or the add button of a folder. A name ending in `/` makes a folder.
- **Delete** in the context menu asks first, then moves the file or folder to the Trash.
- **Show in Changes** in the context menu of a changed file or folder opens the Changes tab filtered to that path. The filter matches parts of paths, so `docs/` also lists `sub/docs/`.

## Bookmarks

- The star on a file or folder of the Explorer bookmarks it. Bookmarks are saved per repository.
- A folder bookmark shows its files as a tree. A file bookmark shows the file with its folder.
- Status colors and letters, stage, unstage, the context menu and Show in Changes work as in the Explorer.
- **Only with changes** keeps the changed files of each bookmark and hides clean file bookmarks.
- A bookmark whose path no longer exists is struck through, and can be removed with its star.
- A path that does not fit is shortened (see `bookmarkPathDisplay`). Hovering shows the full path.

## All bookmarks

- The star in the header replaces the panes with the bookmarks of every repository that has one. Hidden and skipped repositories are left out.
- Each repository is one collapsible line. Its rows work as in the Bookmarks tab.
- The button on a repository line opens its Changes tab.
- The search box has its own text, and searches the paths or the contents under each repository's bookmarks.
- The sort order (within each repository) and **Only with changes** are shared with the Bookmarks tab.

## Search, sort and icons

- The Changes, Explorer and Bookmarks lists can be filtered by path. Every word typed must match. **Esc** clears the box.
- They can be sorted by path, file name, extension or status. The choice is kept per tab.
- In Explorer and Bookmarks, the box can search the file contents instead. **Enter** runs a search of two characters or more.
- A content search lists the files that hold every word, with the lines found. Clicking a line opens the file.
- With `fileIcons` set to `material`, files and folders in Changes, Explorer and commit files have the icons of Orca's Material Icons theme.

## Settings

| Key | Meaning |
| --- | --- |
| `revokedTrust` | JSON rules managed by Untrust and Trust again. These override both forms of trust. |
| `trustedDirs` | One absolute path per line (`~/` allowed; `:` also separates paths, `;` on Windows). The **Trust** buttons add a line. |
| `autoTrustWorkspace` | Repositories of the active workspace scanned without a trusted folder: `off`, `root` (default, the workspace folder only) or `children` (also one level below). |
| `scanDepth` | How many folder levels below the workspace are searched (0-6, default 3). |
| `rootDir` | Absolute path of a folder searched for git repositories (fallback only, must be inside a trusted folder). |
| `changesLayout` | Sections of the Changes tab: `vscode` (default, Staged and Changes, with untracked files under Changes as in VS Code) or `split` (Staged, Changes and Untracked). |
| `changesClick` | What clicking a file in the Changes tab does: `diff` (default) or `open`. Deleted files always show the diff. |
| `diffTabs` | Which tab a diff opens in: `per-file` (default, `<file name>.gitdiff`) or `single` (one shared `preview.gitdiff` tab, replaced on each click). Orca's native diff and opening a file are not affected. |
| `diffLayout` | Layout of the Git Diff tab when it opens: `auto` (default, side by side when the tab is at least `diffSplitMinWidth` wide, one column otherwise), `split` or `unified`. The **Split** / **Unified** buttons in the tab header switch the open tab. |
| `diffSplitMinWidth` | Narrowest tab width in pixels that still shows the split layout with `diffLayout` = `auto` (200-4000, default 800). |
| `fileIcons` | Icons of the file lists (Changes, Explorer and commit files): `off` (default, the generic file icon) or `material` (the file and folder icons of Orca's Material Icons theme, with its light variant on light themes). The icons are bundled with the plugin, so they do not follow the icon theme chosen in Orca. |
| `bookmarkPathDisplay` | How a bookmark path that does not fit is shortened: `start` (default, `…/components/table`), `middle` (`packages/…/table`) or `initials` (`p/w/s/table`). Folders that tell two listed paths apart stay. Hovering shows the full path. |
| `refreshSeconds` | Automatic refresh interval; `0` = manual. |

## Known limitations

- The interface is English only (`src/core/i18n/i18n.ts`).
- A change of `changesLayout`, `changesClick`, `fileIcons` or `bookmarkPathDisplay` applies when the panel is shown again
  (pick another sidebar tab and come back).
- The active workspace is found by the id Orca reports. Without it (older Orca), workspaces with the same name and branch are ambiguous when mapping the active workspace to a folder.
- Diffs larger than 400 KB are truncated.
- The Changes tab lists at most 2000 changed files.
- File history lists the newest 200 commits, and the graph at most 2000.
- A content search shows at most 20 lines per file and 1000 in total.
- **Delete** needs `/usr/bin/trash`, which recent versions of macOS have. Elsewhere it reports that moving to the Trash is not available.
- The Explorer and Bookmarks tabs list at most 5000 files (a bookmark beyond that shows as not found), and color only the first 2000 changed files.
- Hidden repositories are left out of the panel only: the status bar item still counts them.
- Hiding a folder hides the repositories it holds at that moment. Repositories added to it later (a new worktree, for example) are shown.
