import { paneLayout, type PaneLayout } from '../core/panel/panes';
import { themeOf, themeOfClasses } from '../core/panel/place';
import { isReadable } from '../core/repo/summary';

import { viewAllBookmarks } from './all-bookmarks';
import { type Child, h } from './dom';
import { viewHeader } from './header';
import { app, paneBody } from './persist';
import { viewReposPane } from './repo-list';
import { viewCommitPane, viewRepoPane } from './repo-pane';
import { splitter } from './splitter';
import { t, S, dispatchQuietly, activeRepos, selectedRepo } from './state';
import { hideTip } from './tooltip';

export const probe = h('div', { style: 'display:none' });

const isTextField = (el: unknown): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Without the class of Orca (the preview), the luminance of the background tells. */
const inferredTheme = (): 'dark' | 'light' | undefined => {
  probe.style.background = 'var(--orca-background)'; // the body uses color-mix: the computed value is not a plain rgb()
  return themeOf(getComputedStyle(probe).backgroundColor);
};

/** Tells the frame whether the theme is dark or light (scrollbars, selects and checkboxes of the system). */
export const applyColorScheme = (): void => {
  const root = document.documentElement;
  const theme = themeOfClasses([...root.classList]) ?? inferredTheme();
  if (!theme || root.dataset.theme === theme) return; // avoids re-triggering the observer below
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
};

const present = (parts: readonly Child[]): (Node | string)[] =>
  parts.filter((c): c is Node | string => c !== false && c !== undefined && c !== '');

const viewPanes = (): HTMLElement => {
  const repo = selectedRepo();
  const commit =
    repo && isReadable(repo) && S.tab === 'graph' && S.graph?.commit
      ? { repo, graph: S.graph, open: S.graph.commit }
      : undefined;
  const layoutNow = (): PaneLayout =>
    paneLayout({
      closed: S.closed,
      hasRepo: repo !== undefined,
      hasCommit: commit !== undefined,
      reposR: S.reposR,
      paneR: S.paneR,
    });
  const layout = layoutNow();
  const panes = h('div', { class: 'panes' });
  const reposPane = viewReposPane(layout.repos);
  panes.append(reposPane);
  if (!repo || !layout.repo) {
    panes.append(h('div', { class: 'muted pick-hint' }, t('pickRepo')));
    return panes;
  }
  const repoPane = viewRepoPane(repo, layout.repo);
  if (layout.reposSplitter) {
    panes.append(
      splitter({
        pref: 'reposR',
        upper: reposPane,
        total: () => panes.clientHeight,
        resize: () => {
          reposPane.style.maxHeight = `${S.reposR * 100}%`;
        },
      }),
    );
  }
  panes.append(repoPane);
  if (commit && layout.commit) {
    const commitPane = viewCommitPane(commit, layout.commit);
    if (layout.commitSplitter) {
      panes.append(
        splitter({
          pref: 'paneR',
          upper: repoPane,
          total: () => repoPane.offsetHeight + commitPane.offsetHeight,
          resize: () => {
            repoPane.style.flex = `${S.paneR} 1 0`;
            commitPane.style.flex = `${1 - S.paneR} 1 0`;
          },
        }),
      );
    }
    panes.append(commitPane);
  }
  return panes;
};

/** A rebuilt scroll container starts at the top: its position is carried over by `data-scroll`. */
const scrollPositions = (): ReadonlyMap<string | undefined, number> =>
  new Map([...app.querySelectorAll<HTMLElement>('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollTop]));

/** The panes are gone while the all bookmarks view is shown: their positions are carried over it. */
let shownScrolls: ReadonlyMap<string | undefined, number> = new Map();
let drewAllBookmarks = false;

export const draw = (): void => {
  hideTip();
  const scrolls = new Map([...(drewAllBookmarks ? shownScrolls : []), ...scrollPositions()]);
  shownScrolls = scrolls;
  drewAllBookmarks = S.allBookmarks;
  applyColorScheme();
  const hiddenN = S.repos.length - activeRepos().length;
  if (hiddenN === 0 && S.showHidden) dispatchQuietly({ type: 'showHidden', on: false });
  const header = h('div', { class: 'header' }, ...present(viewHeader()));
  const focused = document.activeElement;
  const keep =
    focused instanceof HTMLElement && app.contains(focused) && focused.dataset.key !== undefined
      ? {
          key: focused.dataset.key,
          start: isTextField(focused) ? (focused.selectionStart ?? undefined) : undefined,
          end: isTextField(focused) ? (focused.selectionEnd ?? undefined) : undefined,
        }
      : undefined;
  app.replaceChildren(header, S.allBookmarks ? viewAllBookmarks() : viewPanes());
  for (const el of app.querySelectorAll<HTMLElement>('[data-scroll]'))
    el.scrollTop = scrolls.get(el.dataset.scroll) ?? 0;
  const again = keep && [...app.querySelectorAll<HTMLElement>('[data-key]')].find((el) => el.dataset.key === keep.key);
  if (keep && again) {
    again.focus({ preventScroll: true });
    if (isTextField(again) && keep.start !== undefined) again.setSelectionRange(keep.start, keep.end ?? keep.start);
  }
  // Restore of the saved scroll: the content grows as the files arrive, so it is applied again until it is done.
  if (S.restoreScroll !== undefined && !S.allBookmarks) {
    const body = paneBody('repo');
    if (body) body.scrollTop = S.restoreScroll;
    if (S.files.type !== 'loading') dispatchQuietly({ type: 'restoreScroll', scroll: undefined });
  }
  const repos = paneBody('repos');
  if (S.restoreReposScroll !== undefined && repos) {
    repos.scrollTop = S.restoreReposScroll;
    dispatchQuietly({ type: 'reposScrollRestored' });
  }
};
