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
  config can run commands are skipped, and the panel never discards your changes.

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
this panel to see all the repositories of a folder at once and to move between them. It can stage
and unstage single files, discard the changes of a file, a folder or a whole section after asking, commit what is staged, and undo the last commit after asking.

## Features

- **Repositories**: branch, ahead/behind, staged / modified / untracked / conflict counts, stash, last commit. Optional "only dirty" filter.
- **Folder tree**: repositories are grouped by folder (single-child chains merged, such as `projects/app/.worktrees`). Each group can be collapsed and shows how many of its repositories have changes. A toggle switches to a flat list.
- **Hiding**: the eye button on a repository or folder row hides it from the list, the summary and Fetch. "N hidden" shows hidden repositories again so they can be restored. The choice is kept per repository path.
- **Changes**: file list (flat or tree) with status letters. Clicking a file opens its diff in a central tab. Hovering a file shows its actions: native diff, open file, file history (opens under the row), stage (`+`) or unstage (`-`), and discard for changed and untracked files. Discard asks under the row first: a changed file goes back to its staged (or committed) content, an untracked file is deleted. Hovering a folder or a section header shows the same stage button for all of its files; hovering a folder or the header of a section with changes also shows discard for its changed and untracked files; the question, with the counts, opens at the top of that folder or section.
- **Commit**: a message box at the top of Changes commits the staged files, with the button or ⌘/Ctrl+Enter. The button is disabled while nothing is staged. The draft message is kept per repository until the commit succeeds.
- **Undo Commit**: the button next to Commit removes the last commit and puts its changes back in Staged (`git reset --soft`). It asks first, warns when the commit may already be pushed, and puts the commit message back in an empty box. The first commit and merge commits are refused.
- **Diff**: diff in an editor tab named after the file (`<file name>.gitdiff`, reused when you reopen the same file; with **Diff tabs** (`diffTabs`) set to one shared tab, every diff reuses `preview.gitdiff`), for working-tree changes, commits and file history. It shows the two versions side by side (split) or in one column (unified); by default it picks split only when the tab is wide enough and switches as the tab is resized (**Diff layout**, `diffLayout`). The **Split** / **Unified** buttons in the tab header switch the open tab. A native Orca diff is available too.
- **File history**: commits that touched a file, following renames.
- **Branches**: local and remote. Switch branch (never forced) and Fetch run only from an explicit button.
- **Graph**: commit graph with lanes, branch/tag chips, commit detail and per-file diff. Resizable split between list and detail.
- **Explorer**: every file of the repository as a tree (tracked and untracked, ignored files left out). Changed, added, deleted, untracked and conflicted files have the status colors and letters of the Changes tab, and a folder takes the color of the strongest change inside it. Staged deletions are still listed. Folders start collapsed. Clicking a file opens it; clicking a deleted file opens its diff. With **File icons** (`fileIcons`) set to Material Icon Theme, files and folders here, in Changes and in commit details show the icons of Orca's Material Icons theme instead of the generic file icon. A file with staged changes has an `S` before its status letter, dimmed when more changes are not staged. Hovering a changed file shows stage (`+`) and unstage (`-`), and hovering a folder shows them for the changes inside it, deleted files included (conflicted files are left out). With the path search on, a folder button acts on the matching changes only; content search results have no folder buttons. Right-clicking a file or folder with changes offers **Show in Changes**, which opens the Changes tab filtered to that path (the filter matches parts of paths, so `docs/` also lists `sub/docs/`).
- **Bookmarks**: the files and folders starred in the Explorer tab (the star appears on hover), saved per repository. A folder bookmark shows its files as a tree; a file bookmark shows the file with its folder. Status colors and letters are those of the Explorer. The filter button (Only with changes) keeps the changed files of each bookmark and hides clean file bookmarks. A bookmark whose path no longer exists is struck through and can be removed with its star. Stage, unstage and Show in Changes work as in the Explorer; a bookmark whose file was deleted still offers them.
- **All bookmarks**: the star in the header replaces the panes with the bookmarks of every repo that has one (hidden and skipped repos are left out), one folder line per repo. Rows work as in the Bookmarks tab. The search box has its own text and searches paths or, run with Enter, the contents under each repo's bookmarks; the sort order (within each repo) and Only with changes are shared with the tab. The button on a repo line opens its Changes tab, and Show in Changes on a row opens it filtered to that path.
- On a narrow panel the tabs show only their icons; hover one for its name. Drag a tab onto another tab to reorder it; a vertical marker shows where it will land. You can also focus a tab and press **Alt+Left/Right**. The order is saved across repos and panel reloads.

Everything is read-only except the explicit **Switch**, **Fetch**, **Stage**, **Unstage**, **Discard**, **Commit** and **Undo Commit** actions.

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
the whole workspace folder, or set **Trusted folders** in the plugin settings (see [Settings](#settings)).
The list of skipped repositories can be dismissed: the **n skipped** button opens it again, and it comes
back by itself when a repository is skipped that you have not dismissed, or for a new reason.

## How repositories are found

The plugin searches the active workspace folder, itself included, for repositories up to **Scan depth**
levels down (default 3), also inside other repositories. A folder starting with `.` is listed when it is a
repository itself, but is not searched inside. `node_modules` is not searched and symlinks are not
followed. Each repository found also contributes its worktrees
(`git worktree list`), wherever they are, so worktrees in hidden folders such as `.worktrees/` are listed.
Bare repositories themselves (for example a folder whose `.git` file points to `.bare`) are not listed.
Repositories are labelled with their path relative to the workspace folder. If the workspace contains
no repository, the **Container folder** setting is searched the same way.

For example, with `workspace/` open:

```
workspace/                    listed (workspace)
├── .claude/                  listed (repository in a dot folder, not searched inside)
└── projects/
    ├── api/                  listed (projects/api)
    └── app/                  bare container: .git -> ./.bare, not listed
        ├── .bare/
        ├── main/             listed (projects/app/main)
        ├── .worktrees/topic/ listed through git worktree list
        └── tools/            listed (nested repository)
```

Only folders inside **Trusted folders** are scanned, compared after resolving symlinks (`realpath`).
For each repository, the working tree, the git directory and the common directory (for worktrees,
the target of the `.git` file) must all be inside a trusted folder. With bare repositories or Orca
worktrees, the repository and its worktrees often live in different places (for example
`~/src` and `~/orca/workspaces`): list both.

**Trust the workspace automatically** (`autoTrustWorkspace`) adds one exception: the repository at the
active Orca workspace folder (`root`, the default), or also the repositories directly below it
(`children`), is scanned without being in a trusted folder, as long as its git directory is inside the
workspace folder or a trusted folder. You opened that folder in Orca, so it is treated as trusted;
repositories nested deeper are often clones you have not looked at, so they are not. It never applies
to the **Container folder**, and the config checks below still apply.

The **Trust** buttons append the folder to **Trusted folders** (after resolving symlinks); `/`, your home
folder and paths containing `:`, `;` or a new line are refused. Everything below that folder is then
trusted, nested repositories included.

### Revoke trust

Open a repository row's **Repository actions** menu and choose **Untrust…**. Choose **This repo only**,
**This repo and nested repos**, or **All worktrees of this repository**. The last option follows the
shared Git directory, including worktrees outside the workspace and worktrees added later.
An individual worktree revocation leaves the other worktrees usable.

Explicit revocations override Trusted folders and automatic workspace trust, persist across restarts,
and apply to background polling as well as panel requests. Running operations are interrupted and queued
operations cannot start. Files and existing commits are kept; changes already made by an interrupted
operation are not rolled back. Already open editor tabs and agents previously sent a file remain open.

Use **Trust again…** in the skipped list to remove the displayed revocation for its entire scope.
Other revocations and the config safety checks still apply. Trusting a parent folder does not remove
an explicit revocation. Rules for paths that no longer exist can be removed from **Revoked trust**
in the plugin settings.

## Settings

| Key | Meaning |
| --- | --- |
| `revokedTrust` | JSON rules managed by Untrust and Trust again. These override both forms of trust. |
| `trustedDirs` | One absolute path per line (`~/` allowed; `:` also separates paths, `;` on Windows). The **Trust** buttons add a line. |
| `autoTrustWorkspace` | Repositories of the active workspace scanned without a trusted folder: `off`, `root` (default, the workspace folder only) or `children` (also one level below). |
| `scanDepth` | How many folder levels below the workspace are searched (0-6, default 3). |
| `rootDir` | Absolute path of a folder searched for git repositories (fallback only, must be inside a trusted folder). |
| `changesLayout` | Sections of the Changes tab: `vscode` (default, Staged and Changes, with untracked files under Changes as in VS Code) or `split` (Staged, Changes and Untracked). |
| `diffTabs` | Which tab a diff opens in: `per-file` (default, `<file name>.gitdiff`) or `single` (one shared `preview.gitdiff` tab, replaced on each click). Orca's native diff and opening a file are not affected. |
| `diffLayout` | Layout of the Git Diff tab when it opens: `auto` (default, side by side when the tab is at least `diffSplitMinWidth` wide, one column otherwise), `split` or `unified`. The **Split** / **Unified** buttons in the tab header switch the open tab. |
| `diffSplitMinWidth` | Narrowest tab width in pixels that still shows the split layout with `diffLayout` = `auto` (200-4000, default 800). |
| `fileIcons` | Icons of the file lists (Changes, Explorer and commit files): `off` (default, the generic file icon) or `material` (the file and folder icons of Orca's Material Icons theme, with its light variant on light themes). The icons are bundled with the plugin, so they do not follow the icon theme chosen in Orca. |
| `bookmarkPathDisplay` | How a bookmark path that does not fit is shortened: `start` (default, `…/components/table`), `middle` (`packages/…/table`) or `initials` (`p/w/s/table`). Folders that tell two listed paths apart stay. Hovering shows the full path. |
| `refreshSeconds` | Automatic refresh interval; `0` = manual. |

## Security notes

The plugin runs as a `trusted-worker`: its worker has your user's access and executes `git` (and, for
the native diff, the `orca` CLI). Every request is validated: repositories must be ones the last scan found
and accepted, file paths must be relative without `..`, commit hashes must be hexadecimal, and untracked files
cannot be read through symlinks that leave the repository. Temporary diff files are written to
`.repo-deck/` in the repository (excluded locally through `info/exclude` in the common git directory, never versioned) and overwritten at every preview. Git's local exclude is not a `.gitignore`: tools that only read `.gitignore` (`npm pack`, Docker build contexts, rsync, zip) will include the `.repo-deck/*.gitdiff` files, which hold the diffs you opened, so delete the folder before packaging a repository. It cannot live inside `.git`: Orca's file watcher ignores that folder, so an open diff tab would not refresh.

**Trust model.** Background reads run `git` every 120 seconds even with the panel closed, so the plugin checks each repository before running anything else in it:

- Before any other command, `git config --list --show-scope` (which runs nothing) is read. A repository is skipped, with a warning in the panel, when its own config (`.git/config`, files it includes, `config.worktree`) sets a key that can run a command or move the working tree: `filter.*.{clean,smudge,process}`, a non-boolean `core.fsmonitor`, `core.{sshCommand,gitProxy,askPass,worktree,alternateRefsCommand}`, `credential.*helper`, `gpg.*program`, `diff.external`, `diff.*.{command,textconv}`, `merge.*.driver`, `remote.*.{uploadpack,receivepack}`, `protocol.*allow`, `uploadpack.packObjectsHook`. The standard `git lfs install --local` filter values are allowed. Global and system config are yours and are not checked. This is a deny list, so it may miss something.
- Reads run with `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `log.showSignature=false`, `--ignore-submodules=all` (submodules are never entered), `color.ui=never`, no optional index locks, no external diff or textconv drivers, and `GIT_CEILING_DIRECTORIES` so a broken `.git` never makes git use a parent repository.
- `core.hooksPath` is not a reason to skip a repository (husky and similar tools use it).

The explicit **Fetch**, **Switch**, **Stage**, **Unstage**, **Discard**, **Commit** and **Undo Commit** actions are different: they run `git` with the repository's hooks (such as `post-checkout`) and your global configuration, exactly as if you ran them in a terminal. Stage and Unstage run `git add` and `git reset` on the listed file paths (one file, a folder or a whole section) with `--literal-pathspecs`, so a file name is never read as a pathspec; `git add` applies the clean filters of your global configuration (such as Git LFS). Conflicted files get no stage button and are left out of folder and section buttons, because staging marks them resolved. Discard works on one file, one folder or one section (the files shown in it): a changed file runs `git restore --worktree` (the staged part of the file is kept), an untracked file runs `git clean -f`, which never deletes ignored or tracked files; a folder or a section restores its changed files first and stops there if that fails; both use `--literal-pathspecs`. Neither can be undone. Commit runs `git commit` with your message, so `pre-commit`, `commit-msg` and the other commit hooks run, and signing follows your global configuration. Undo Commit runs `git reset --soft HEAD~1`, which rewrites history but leaves your files as they are; it never pushes. Still, do not open folders whose `.git` you received from someone you do not trust.

**Windows.** The native diff needs `orca.exe` on `PATH`; without it the plugin falls back to its own preview.

## Develop

```sh
orca plugin validate .
orca plugin dev watch .     # load into Orca with logs
pnpm install && pnpm run typecheck # also writes the API typings into .orca/
pnpm test                   # Vitest: parsers, layout, validation, panel and editor DOM (happy-dom)
pnpm run lint               # Oxlint with type-aware rules
pnpm run format             # Oxfmt (format:check only reports)
```

`src/core/fileicon/data.ts` is generated. To update the icons, run the generator on a checkout of
`plugins/material-icons` from [stablyai/orca-plugins](https://github.com/stablyai/orca-plugins), passing the commit:

```sh
node tools/gen-fileicons.mjs <orca-plugins>/plugins/material-icons src/core/fileicon/data.ts <commit>
```

It fails if an SVG contains scripts, event handlers or external references.

To regenerate the Pierre diff bundle and its license notices after installing dependencies, run
`node tools/pierre/build.mjs` and commit the updated files in `vendor/`.

## Known limitations

- The interface is English only (`src/core/i18n/i18n.ts`). A change of `changesLayout`, `fileIcons` or `bookmarkPathDisplay` needs a panel reload.
- The active workspace is found by the id Orca reports. Without it (older Orca), workspaces with the same name and branch are ambiguous when mapping the active workspace to a folder.
- Diffs larger than 400 KB are truncated.
- The Explorer and Bookmarks tabs list at most 5000 files (a bookmark beyond that shows as not found), and colors only the first 2000 changed files (the Changes tab limit).
- Hidden repositories are left out of the panel only: the status bar item still counts them.
- Hiding a folder hides the repositories it holds at that moment. Repositories added to it later (a new worktree, for example) are shown.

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
