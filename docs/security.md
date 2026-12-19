# Security

[← README](../README.md)

## How repositories are found

The plugin searches the active workspace folder, itself included, for repositories up to **Scan depth**
levels down (default 3), also inside other repositories. A folder starting with `.` is listed when it is a
repository itself, but is not searched inside. `node_modules` is not searched and symlinks are not
followed. Each repository found also contributes its worktrees
(`git worktree list`), wherever they are, so worktrees in hidden folders such as `.worktrees/` are listed.
Bare repositories themselves (for example a folder whose `.git` file points to `.bare`) are not listed.
Repositories are labelled with their path relative to the workspace folder. If the workspace contains
no repository, the **Container folder** setting is searched the same way.
The parent folder of a single-repository workspace is not scanned (the upstream plugin scans it).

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

## Security notes

The plugin runs as a `trusted-worker`: its worker has your user's access and executes `git` (and, for
the native diff, the `orca` CLI, for **Delete**, `/usr/bin/trash`, and for **Reveal in Finder**, `/usr/bin/open -R`).

### Requests from the panel

- Repositories must be ones the last scan found and accepted.
- File paths must be relative, without `..`.
- Commit hashes must be hexadecimal.
- Untracked files cannot be read through symlinks that leave the repository.

### Temporary diff files

- They are written to `.repo-deck/` in the repository. The latest 20 are kept.
- The folder is excluded locally, through `info/exclude` in the common git directory, so it is never versioned.
- Nothing is written when `.repo-deck` is a symlink.

Git's local exclude is not a `.gitignore`: tools that only read `.gitignore` (`npm pack`, Docker build
contexts, rsync, zip) will include the `.repo-deck/*.gitdiff` files, which hold the diffs you opened, so
delete the folder before packaging a repository. The folder cannot live inside `.git`: Orca's file watcher
ignores that folder, so an open diff tab would not refresh.

### Trust model

Background reads run `git` every 120 seconds even with the panel closed, so the plugin checks each
repository before running anything else in it:

- Before any other command, `git config --list --show-scope` (which runs nothing) is read.
- A repository is skipped, with a warning in the panel, when its own config (`.git/config`, files it includes, `config.worktree`) sets a key that can run a command or move the working tree: `filter.*.{clean,smudge,process}`, a non-boolean `core.fsmonitor`, `core.{sshCommand,gitProxy,askPass,worktree,alternateRefsCommand}`, `credential.*helper`, `gpg.*program`, `diff.external`, `diff.*.{command,textconv}`, `merge.*.driver`, `remote.*.{uploadpack,receivepack}`, `protocol.*allow`, `uploadpack.packObjectsHook`.
- The standard `git lfs install --local` filter values are allowed.
- `core.hooksPath` is not a reason to skip a repository (husky and similar tools use it).
- Global and system config are yours and are not checked.
- This is a deny list, so it may miss something.

Reads run with `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `log.showSignature=false`,
`--ignore-submodules=all` (submodules are never entered), `color.ui=never`, no optional index locks, no
external diff or textconv drivers, and `GIT_CEILING_DIRECTORIES` so a broken `.git` never makes git use a
parent repository.

### Explicit actions

**Fetch**, **Switch**, **Stage**, **Unstage**, **Discard**, **Commit** and **Undo Commit** are different:
they run `git` with the repository's hooks (such as `post-checkout`) and your global configuration,
exactly as if you ran them in a terminal. Do not open folders whose `.git` you received from someone you
do not trust.

- Stage and Unstage run `git add` and `git reset` on the listed file paths with `--literal-pathspecs`, so a file name is never read as a pathspec. `git add` applies the clean filters of your global configuration (such as Git LFS).
- Conflicted files are left out of stage, because staging marks them resolved.
- Discard works on the files of one row, folder or section. An unstaged change runs `git restore --worktree` (the staged part of the file is kept). An untracked file runs `git clean -f`, which never deletes ignored or tracked files.
- A folder or a section restores its unstaged files first, and stops there if that fails.
- Discard cannot be undone.
- Commit runs `git commit` with your message, so `pre-commit`, `commit-msg` and the other commit hooks run, and signing follows your global configuration.
- Undo Commit runs `git reset --soft HEAD~1`, which rewrites history but leaves your files as they are. It never pushes.

**New File**, **New Folder** and **Delete** do not run git.

- A new file never overwrites an existing one.
- Creating and deleting are refused outside the repository and inside `.git`.
- Deleting a symlink moves the link to the Trash, never what it points to.

**Windows.** The native diff needs `orca.exe` on `PATH`; without it the plugin falls back to its own preview.
