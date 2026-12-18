# Repo Deck

Every repo in your workspace, on one deck.

Orca's Source Control shows one repository at a time. Repo Deck shows them all, in one right-sidebar
panel of [Orca](https://github.com/stablyai/orca). It is for a project folder that holds several
repositories with no common `.git` (for example `project/api`, `project/web`, `project/docs`).

![Repo Deck listing five repositories with their branches and change counts, above the staged and unstaged files of one of them](assets/screenshot-changes.png)

- **See the whole deck**: changes, ahead/behind, branch and stash of every repository, grouped by
  folder, with a single **Fetch** for all of them.
- **Pick a card**: diffs, commit graph, file history, explorer and bookmarks for the repository you
  select, plus stage and commit.
- **Play it safe**: only the workspace and the folders you trust are scanned, repositories whose own
  config can run commands are skipped, and the panel discards or deletes nothing without asking.

> Derived from [gino8080/orca-git-overview](https://github.com/gino8080/orca-git-overview), with
> hardening (see [Security](#security)).

## When to use it

Repo Deck complements Orca's native Source Control view and does not replace it: review one repository
in depth there, and use this panel to see all the repositories of a folder and move between them.

| Your setup | Use |
| --- | --- |
| A folder of **independent git repositories** (each with its own `.git`, none in the parent) | **Repo Deck** |
| A repository holding others in ignored folders, including bare repositories with worktrees | **Repo Deck**, down to **Scan depth** levels |
| A folder workspace with **worktrees attached in Orca** | Orca's Source Control |
| A single repository | Orca's Source Control (Repo Deck lists it and its worktrees) |

The plugin does not manage worktrees. It reads repositories straight from disk.

## Features

The panel has a header and up to three panes: **Repositories**, **Details** (the selected repository,
with the Explorer, Bookmarks, Changes, Branches and Graph tabs) and **Commit** (the commit picked in the
graph).

- **Repositories**: branch, change counts, ahead/behind and stashes of every repository, grouped by folder, with search by path or branch, filtering and hiding.
- **Header and status bar**: Fetch and refresh for all repositories, and a summary in Orca's status bar.
- **Changes**: the changed files, with diff, stage, unstage and discard per file, folder or section.
- **Commit**: commit the staged files, and undo the last commit.
- **Diff**: side by side or in one column, in an editor tab.
- **Diff from the editor**: in common source files, pick **Repo Deck Diff** beside Source to see the changes of the saved file.
- **File history**: the commits that touched a file, following renames.
- **Branches**: local and remote branches, with a switch that is never forced.
- **Graph**: the commit graph, with the files and diffs of each commit.
- **Explorer**: the files of the repository, with their state, diff, stage, new file and delete, and sending a file to an agent.
- **Bookmarks**: starred files and folders, per repository or all repositories at once, with the diff of changed files.
- **Context menu**: right-click a file or folder for the actions that have no button on its row.
- **Search and sort**: filter by path, search the contents and sort the file lists.

[Features and settings](docs/features.md) describes each of them.

## Requirements

- Orca `>= 1.4.291`
- `git` >= 2.36 on `PATH` (`git worktree list -z`, `rev-parse --path-format`, `config --show-scope`)

## Install

Repo Deck is listed in Orca's community catalog (unreviewed). Install it on each machine with the
`orca` CLI, in one of two ways.

**Newest release.** Without a version Orca installs the newest `vX.Y.Z` tag, pinned to its commit:

```sh
orca plugin install yo-goto/orca-repo-deck
```

**Pinned version.** Install one exact tag or commit:

```sh
orca plugin install yo-goto/orca-repo-deck@<tag or commit>
```

`orca plugin update` never moves a commit pin. To upgrade, install a newer one the same way.

Both ways first stop with `approval_required`. Orca prints the access the plugin asks for, the
publisher (`yo-goto`) and the source repository, with the exact command to re-run with
`--approve <fingerprint>`. Check them before running it. An update that asks for more access stops
for approval again.

After installing, the repository at the active workspace folder is scanned right away. Other
repositories are listed as *not trusted yet*: press **Trust** next to one, or **Trust <folder>** to trust
the whole workspace folder, or set **Trusted folders** in the plugin [settings](docs/features.md#settings).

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

- The interface is English only.
- **Delete** needs `/usr/bin/trash`, which recent versions of macOS have.
- Large diffs and long lists are truncated.

[All limitations](docs/features.md#known-limitations) has the exact numbers and the rest.

## Develop

See [Development](docs/development.md).

## Acknowledgements

- [orca-git-overview](https://github.com/gino8080/orca-git-overview) by
  [gino8080](https://github.com/gino8080): Repo Deck started as a fork of this plugin and builds on its
  design and code. Thank you.
- [Orca](https://github.com/stablyai/orca): the app and plugin API this runs on.

## License

Repo Deck is licensed under the [MIT License](LICENSE). Bundled components keep their own licenses
(see [Third-party notices](THIRD_PARTY_NOTICES.txt)):

- [Pierre Diffs](https://github.com/pierrecomputer/pierre) and Highlights, which render the diffs, are
  under Apache-2.0. [Their third-party licenses](vendor/pierre-licenses/THIRD_PARTY.txt) have the full texts.
- The optional file icons are copied from
  [Material Icon Theme for Orca](https://github.com/stablyai/orca-plugins/tree/main/plugins/material-icons) 1.2.0,
  which takes them from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme).
  Both are MIT. Some icons are product logos, which remain trademarks of their owners and are used only to
  show a file's type. This plugin is not affiliated with those projects.
