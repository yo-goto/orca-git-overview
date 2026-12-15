# Repo Deck

Every repo in your workspace, on one deck.

Orca's Source Control shows one repository at a time. Repo Deck shows them all, in one right-sidebar
panel of [Orca](https://github.com/stablyai/orca). It is for a project folder that holds several
repositories with no common `.git` (for example `project/api`, `project/web`, `project/docs`).

- **See the whole deck**: changes, ahead/behind, branch and stash of every repository, grouped by
  folder, with a single **Fetch** for all of them.
- **Pick a card**: diffs, commit graph, file history, explorer and bookmarks for the repository you
  select, plus stage and commit.
- **Play it safe**: only the workspace and the folders you trust are scanned, repositories whose own
  config can run commands are skipped, and the panel discards or deletes nothing without asking.

> Derived from [gino8080/orca-git-overview](https://github.com/gino8080/orca-git-overview) as a hardened fork.
> Only the repository at the active workspace folder and the **Trusted folders** are scanned, the parent
> folder of a single-repository workspace is no longer scanned, and repositories whose own config can
> run commands are skipped.

## What it covers, and what it does not

| Your setup | Use |
| --- | --- |
| A folder whose sub-folders are **independent git repositories** (each with its own `.git`, no `.git` in the parent) | **This plugin.** It finds them by scanning the folder. |
| A repository that holds other repositories in ignored folders, including bare repositories with worktrees | **This plugin.** Nested repositories are found up to **Scan depth** levels down, with their worktrees. |
| A folder workspace with **worktrees attached in Orca** | Orca's native Source Control, which builds its per-repo cards from attached-worktree lineage and never scans the disk. |
| A single repository | Orca's native Source Control. The plugin lists that repository and its worktrees (`git worktree list`). |

The plugin does not manage worktrees. It reads repositories straight from disk.

## How it relates to Orca's Source Control

It **complements** the native Source Control view and does not replace it (Orca's plugin API has no
extension point for that view). Use the native view to review one repository in depth; use
this panel to see all the repositories of a folder at once and to move between them.

## Features

The panel has a header and up to three panes: **Repositories**, **Details** (the selected repository,
with the Explorer, Bookmarks, Changes, Branches and Graph tabs) and **Commit** (the commit picked in the
graph).

- **Repositories**: branch, change counts, ahead/behind and stashes of every repository, grouped by folder, with filtering and hiding.
- **Header and status bar**: Fetch and refresh for all repositories, and a summary in Orca's status bar.
- **Changes**: the changed files, with diff, stage, unstage and discard per file, folder or section.
- **Commit**: commit the staged files, and undo the last commit.
- **Diff**: side by side or in one column, in an editor tab.
- **File history**: the commits that touched a file, following renames.
- **Branches**: local and remote branches, with a switch that is never forced.
- **Graph**: the commit graph, with the files and diffs of each commit.
- **Explorer**: the files of the repository, with their state, stage, new file and delete, and sending a file to an agent.
- **Bookmarks**: starred files and folders, per repository or all repositories at once.
- **Search and sort**: filter by path, search the contents and sort the file lists.

[Features and settings](docs/features.md) describes each of them.

## Requirements

- Orca `>= 1.4.248`
- `git` >= 2.36 on `PATH` (`git worktree list -z`, `rev-parse --path-format`, `config --show-scope`)

## Install

This fork is not listed in Orca's official or community catalogs. Install it on each machine with
the `orca` CLI, in one of two ways.

**Newest commit of `main`.** This repository has no version tags, so without a version Orca installs
the newest commit of the default branch (`main`), pinned to that commit:

```sh
orca plugin install yo-goto/orca-git-overview
```

`orca plugin update` moves it to the newest commit of `main`.

**Pinned commit.** Install one exact commit, for example the `commit` of the newest entry in
`releases` of [`orca-catalog.json`](orca-catalog.json):

```sh
orca plugin install yo-goto/orca-git-overview@<commit>
```

`orca plugin update` never moves a commit pin. To upgrade, install a newer commit the same way.

Both ways first stop with `approval_required`. Orca prints the access the plugin asks for, the
publisher (`yo-goto`) and the source repository, with the exact command to re-run with
`--approve <fingerprint>`. Check them before running it. An update that asks for more access stops
for approval again.

After installing, the repository at the active workspace folder is scanned right away. Other
repositories are listed as *not trusted yet*: press **Trust** next to one, or **Trust <folder>** to trust
the whole workspace folder, or set **Trusted folders** in the plugin settings (see [Settings](docs/features.md#settings)).
The list of skipped repositories can be dismissed: a warning button with their number opens it again, and
it comes back by itself when a repository is skipped that you have not dismissed, or for a new reason.

## Security

Reading is all the panel does on its own, apart from temporary diff files (see
[Security notes](docs/security.md#security-notes)). Your repositories change only through **Switch**, **Fetch**,
**Stage**, **Unstage**, **Discard**, **Commit**, **Undo Commit**, **New File**, **New Folder** and
**Delete**.

- The plugin runs as a `trusted-worker`, with your user's access.
- Only the repository at the active workspace folder and the **Trusted folders** are scanned (see [How repositories are found](docs/security.md#how-repositories-are-found)).
- A repository whose own config can run commands is skipped.
- Background reads run without the repository's hooks. The explicit Git actions run them, so do not open folders whose `.git` you received from someone you do not trust.

[Security](docs/security.md) has the details, including how to [revoke trust](docs/security.md#revoke-trust).

## Known limitations

- The interface is English only (`src/core/i18n/i18n.ts`).
- A change of `changesLayout`, `changesClick`, `fileIcons` or `bookmarkPathDisplay` needs a panel reload.
- The active workspace is found by the id Orca reports. Without it (older Orca), workspaces with the same name and branch are ambiguous when mapping the active workspace to a folder.
- Diffs larger than 400 KB are truncated.
- The Changes tab lists at most 2000 changed files.
- File history lists the newest 200 commits, and the graph at most 2000.
- A content search shows at most 20 lines per file and 1000 in total.
- **Delete** needs `/usr/bin/trash`, which recent versions of macOS have. Elsewhere it reports that moving to the Trash is not available.
- The Explorer and Bookmarks tabs list at most 5000 files (a bookmark beyond that shows as not found), and color only the first 2000 changed files.
- Hidden repositories are left out of the panel only: the status bar item still counts them.
- Hiding a folder hides the repositories it holds at that moment. Repositories added to it later (a new worktree, for example) are shown.

## Develop

See [Development](docs/development.md).

## Acknowledgements

- [orca-git-overview](https://github.com/gino8080/orca-git-overview) by
  [gino8080](https://github.com/gino8080): Repo Deck started as a fork of this plugin and builds on its
  design and code. Thank you.
- [Orca](https://github.com/stablyai/orca): the app and plugin API this runs on.
- [Pierre Diffs](https://github.com/pierrecomputer/pierre): renders the diffs.
- [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) and
  [its Orca port](https://github.com/stablyai/orca-plugins/tree/main/plugins/material-icons): the
  optional file icons.

## License

Repo Deck is licensed under the [MIT License](LICENSE). Bundled third-party components
retain their own licenses. See [Third-party notices](THIRD_PARTY_NOTICES.txt) for details.

The diff renderer bundles Pierre Diffs and Highlights under Apache-2.0.
[The diff bundle's third-party licenses](vendor/pierre-licenses/THIRD_PARTY.txt) contains the
full license texts and notices for Pierre and its bundled dependencies.

The file icons (`src/core/fileicon/data.ts`) are copied from
[Material Icon Theme for Orca](https://github.com/stablyai/orca-plugins/tree/main/plugins/material-icons) 1.2.0,
which takes them from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme).
Both are MIT; their copyright and license text are in `THIRD_PARTY_NOTICES.txt`. Some icons are product logos,
which remain trademarks of their owners and are used only to show a file's type. This plugin is not affiliated
with those projects.
