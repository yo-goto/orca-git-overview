# DESIGN

Guidelines for the look and interaction of the Repo Deck panel (`src/panel/`) and the diff editor (`src/editor/`). Anything that types or tests can verify is left to them; this file records only the intent that is hard to read from the code.

## Context

- The panel lives in Orca's right sidebar. It is roughly 300–400px wide and shares its height with other panels
- The question to answer at a glance is "which repository has something going on". Put one repository or file on each row, and show its state with a small badge and a color
- It is used in both dark and light themes. When the Orca theme changes, the panel is not reloaded: only the CSS variables are replaced

## Principles

- The words for the parts of the panel are in `GLOSSARY.md`
- The panel is a fixed header over panes. All bookmarks is the one view that replaces the panes: it covers every repo, which no pane of the selected repo could. Each pane scrolls on its own, so that a long repo list never pushes the selected repo out of sight. Which panes there are and how tall they are is decided in `src/core/panel/panes.ts`
- A pane header stays visible and collapses its pane. The Repositories and Details headers show their buttons only while the pane is open. The panel header's buttons have the same size, spacing and borderless look as the pane header's. Do not scroll the panel as a whole, and give every new scroll container a `data-scroll` key so that a render keeps its position
- The Repo pane is labeled `Details:` followed by the selected repo's path relative to the root. Color the path with `--c-info`, keep it visible when collapsed, and preserve its end when space is short. Its tooltip shows the absolute path
- The Commit pane is labeled `Commit:` followed by the first ten characters of the hash, in monospace and `--c-purple`. The tooltip shows the full hash, and the header stays the same when collapsed
- Pack information densely. Choose text sizes from `--text-*` and corner radii from `--radius*` in `src/panel/style.ts` (stylelint rejects other `font-size` and `border-radius` values). Use `--radius-pill` for chips and badges. When none fits, add a token instead of writing the value inline
- Choose colors by the meaning of the state: success `--c-ok`, warning `--c-warn`, info `--c-info`, danger `--c-danger`, conflict `--c-conflict`. Override the light values in `:root[data-theme='light']`
- Name the meaning of a state in `src/core/` with `SemanticStatus` (`src/core/status.ts`). Only the panel turns it into a class name, with `statusClass`
- Build surfaces and lines from Orca's `--orca-background` and `--orca-foreground` with `color-mix` (`--surface`, `--line`, `--hover`, `--sel`, `--dim`). They follow the theme automatically. Orca's `--orca-card`, `--orca-border` and `--orca-muted-foreground` are not used, so that there is one way to build them
- Make the background of a notice from its state color (`--bg-*`)
- Leave the accent (`--accent`) to Orca's `--orca-primary`. In the default theme it is black and white, so the panel looks like Orca's own UI. Do not pin it to a custom blue or similar
- Use `--radius` (6px) for corners, not Orca's `--orca-radius` (10px by default), which is too round for dense rows and small buttons
- A view that loads data tells loading, failure and empty apart. Hold the state in `Remote<T>` from `src/core/remote.ts` and render it with `remoteView`
  - Keep showing the previous content during a reload, so the view does not flicker
  - Show a failure of the first load inside the tab, and a failure of a reload in the header
- Show the result of an action in place. When it fails, say why in a sentence; never leave the panel silently doing nothing

## Interaction and accessibility

- Build icon-only buttons with `iconBtn` (`rowBtn` inside a row). The same description goes into `title` and `aria-label`
- Build a clickable row by passing `onclick` to `h`. It gets `role="button"`, `tabIndex`, and Enter and Space handling
- During tab reordering, highlight the hovered tab and show a vertical Tab drop marker at the insertion edge. Keep the tabs still until drop so the target does not move under the pointer
- Write tooltips with the `title` attribute. Orca's panels do not show the native `title`, so `src/panel/tooltip.ts` picks it up and displays it

## Row buttons and context menus

For the file and folder rows of the Explorer, Bookmarks and Changes tabs.

- A new action on a file goes into the context menu. A button on the row is the exception
- A row button is for an action pressed often (stage, unstage, diff, discard) or for showing a state (the star of a bookmarked path)
- A file or folder row has at most four buttons (`tests/panel/row-button-limit.test.ts`). Move one into the menu before adding another
- Every action of a row button is also in the menu of that row
- The menu is separated into open, git, other, create and destroy, in that order (`src/core/panel/rowmenu.ts`). What cannot be undone comes last
- An item that does not apply to the row is left out, not dimmed

## Do / Don't

| Do | Don't |
|---|---|
| Write colors as tokens (`var(--c-ok)` and so on) | Write them directly, such as `color:#f00` (`tests/panel/style.test.ts` and `tests/repo/tokens.test.ts` fail) |
| When a new color is needed, add it to `:root` under a name that says what it means, and decide its light value too | Decide it by looking at the dark theme only |
| Add tooltips with the `title` attribute | Build a separate tooltip mechanism |
| When you add a screen for a new state, add a preview scenario (`tools/preview/fixtures.ts`) | Stop after looking at the happy path |
| Write a union that contains object types with one member per line (lint rule `local/multiline-union`) | Hold the state as a combination of several flags |

## Exceptions

- The line colors of the graph (`src/core/graph/layout.ts`) and the colors of the file icons (`src/core/fileicon/data.ts`) are not tokens, because the color itself is the data

## How to check

- For the look, capture dark and light with `nu scripts/preview.nu <worktree name> --shots <dir>` and look at them
- For a change that must not alter the look, confirm that `--styles` is identical before and after
- For a change that uses Orca's theme variables, check the real Orca as well as the preview (the values in `tools/preview/theme.ts` match Orca's default theme only for the variables the panel uses)
