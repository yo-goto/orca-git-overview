# Repo Deck

The words used for what the panel shows and for the parts it is made of. New names in code and documents follow this list. `tests/repo/glossary.test.ts` fails when an identifier or a class name uses an alias listed under `_Avoid_`. `DESIGN.md` covers how the parts look and behave. [`docs/anatomy.md`](docs/anatomy.md) shows the parts on the panel.

## Domain

**Pull request**:
The GitHub request associated with the selected local branch, fetched through `gh`.

**Check**:
One CI result on the head of a pull request: a GitHub check run or commit status.

**Viewed**:
The mark GitHub keeps, per user, on one file of a pull request once the user has looked at it. It lapses when the file changes.
_Avoid_: reviewed

**Root**:
The folder whose repos the panel lists.
_Avoid_: group, group folder

**Repo**:
A git working directory found under the root and listed by the panel.
_Avoid_: project, package

**Workspace**:
A folder opened in Orca. It is not a git worktree.
_Avoid_: project

**Workspace state**:
What the panel remembers of each workspace and brings back when it becomes active again: the selected repo, the tab, the scroll and the closed sections, and while the panel lives also the searches, the selected file and the graph.

**Worktree**:
A git worktree, never an Orca workspace.

**Folder group**:
A folder between the root and some repos, shown as one level of the repo tree.
_Avoid_: group, directory section

**Nested repo**:
A repo whose folder is inside the folder of another repo, its parent repo. The repo tree shows it under the parent repo's row. The root repo is not treated as a parent.

**Change**:
One file of a repo that differs from the last commit.

**Change group**:
The kind of a change: staged, unstaged, untracked or conflict.
_Avoid_: group, status

**Undo commit**:
Removing the last commit of a repo and putting its changes back in staged.
_Avoid_: amend, revert, uncommit

**Remove worktree**:
Taking a linked worktree off the disk with git, never forced, and, if asked, deleting its branch when it is merged.
_Avoid_: delete worktree, clean up

**Status**:
What a state means to the reader (success, warning, information, danger, conflict or retyped). It chooses the color.
_Avoid_: severity, level

**Hidden repo**:
A repo the user took out of the list.
_Avoid_: ignored, skipped

**Skipped repo**:
A repo the panel does not read because doing so is not safe.
_Avoid_: hidden, blocked

**Revoked trust**:
An explicit rule that prevents the plugin from using a repo, its nested repos, or all worktrees sharing its Git common directory. It overrides trusted folders and automatic workspace trust until explicitly restored.

## Screen

**Panel**:
The whole view of the plugin in Orca's right sidebar.
_Avoid_: sidebar, screen

**All bookmarks**:
The view that stands in for the panes and lists the bookmarks of every repo, under one folder disclosure per repo. The star in the header switches it.
_Avoid_: global bookmarks

**Header**:
The fixed top of the panel: root name, repo total, summary chips, panel-wide actions and notices.

**Pane**:
A vertical part of the panel that can be collapsed and scrolls on its own. There are three: the Repositories pane, the Repo pane (labeled Details, for the selected repo) and the Commit pane (the selected commit).
_Avoid_: section, area, detail

**Pane header**:
The title row of a pane. It stays visible while the pane's content scrolls, and collapses the pane.

**Splitter**:
The draggable boundary between two panes.
_Avoid_: sash, divider

**Tab**:
One of the views of the Repo pane: Explorer, Bookmarks, Changes, Branches, Graph or Pull request.

**Section**:
A collapsible group of rows inside a pane, such as the staged changes.
_Avoid_: group, pane

**Row**:
One line of a list, such as a repo, a file or a commit.
_Avoid_: item, entry

**Menu item**:
One action in a menu that opens from a button or a right click. It is not a row.

**Folder disclosure**:
The collapsible line of a folder: a folder group, a folder in a file tree or a folder bookmark. It is built like a section but is not one.
_Avoid_: directory section, folder section

**Notice**:
A message block that reports a result or a problem.
_Avoid_: note, banner, alert

**Rendered diff**:
The view of a markdown diff that shows both versions rendered, block by block, instead of their lines. Switched to with the Text / Rendered buttons.

**Block**:
A top-level part of a markdown document (heading, paragraph, list, table, diagram), the unit the rendered diff pairs, marks and folds.

**Editor diff view**:
The "Repo Deck Diff" choice beside Source in Orca's editor: the working-tree diff of the changed file that has the same contents as the open one.

## Markers

**Tab drop marker**:
The vertical line at a tab's edge that shows where a dragged tab will be inserted.

**Status dot**:
The colored dot before a repo name.

**Status letter**:
The one-letter state of a changed file.
_Avoid_: code

**Staged mark**:
The `S` before the status letter of a file in the Explorer and Bookmarks tabs: its changes are staged. It is dimmed when more changes are not staged.
_Avoid_: staged badge

**Bookmark filter**:
The **Only bookmarked** toggle of the Changes tab: it lists the changes of bookmarked files and of files under bookmarked folders.
_Avoid_: star filter

**Shortened path**:
A bookmark path with folders left out or cut to their first letter so that it fits. The last name stays whole.
_Avoid_: truncated path, abbreviated path

**Repo search**:
The search box that a button in the Repositories pane header opens. It lists the repos whose name or branch matches.

**Summary chip**:
A bordered count of unreadable or conflicted repos in the header. The repo total is plain text.
_Avoid_: badge, pill

**Count pill**:
A filled counter on a repo row, such as the number of modified files.
_Avoid_: badge, chip

**Ref label**:
The name of a branch or tag shown on a commit.
_Avoid_: ref chip, badge

**Section count**:
The number of rows in a section or pane, at the end of its title.
_Avoid_: badge
