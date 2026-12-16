# Changelog

## [0.10.0] - 2026-12-17

### Added

- **editor**: Add an Open file button to the diff tab
- **graph**: Remove a linked worktree from the repository actions
- **branches**: Show how long ago each branch's last commit was
- **branches**: Show a branch in Graph from its row
- **graph**: Switch to a branch from its ref label
- **tree**: Show every folder of a file tree on its own line
- **changes**: Bookmark from Changes and filter by bookmarks
- **core**: Parse gh pr view output into a pull request
- **worker**: Read the pull request of a branch with gh
- **pr**: Add pull request tab and file diffs
- **pr**: Show the title, description and checks of a pull request
- **pr**: Show file status, line counts and commits of a pull request
- **pr**: Sync the viewed state of pull request files with GitHub
- **graph**: Put the load more button at the end of the graph

### Fixed

- Keep the continuation lines of a git error message
- **explorer**: Hide the origin of a git add -N rename
- **panel**: Preserve keyboard focus across redraws

### Performance

- **worker**: Skip the full rescan after repo.fetch
- **pr**: Build the diff of a pull request file from the local commits
