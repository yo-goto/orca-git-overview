// HTML panel (DOM) of Repo Deck: repos, changes with side-by-side diff, branches, history.
import { parsePrefs, parseViewSettings, type ViewSettings } from '../core/panel/prefs';
import { parseWorkspaces } from '../core/panel/workspace-state';

import { latest } from './async';
import { h } from './dom';
import { refresh, showActiveWorkspace, trustChanged } from './loaders';
import { app, holdScroll, saveView } from './persist';
import { probe, applyColorScheme, draw } from './render';
import { watchShown } from './shown';
import { S, dispatch, render, setRenderer } from './state';
import { STYLE } from './style';
import { tip } from './tooltip';

document.body.append(app, probe, tip);
setRenderer(draw);
// Orca changes the theme variables on the frame that is already open: re-read without waiting for a render.
new MutationObserver(() => {
  const before = document.documentElement.dataset.theme;
  applyColorScheme();
  if (S.fileIcons && document.documentElement.dataset.theme !== before) render();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['style', 'class'],
});
document.head.append(h('style', {}, STYLE));

const read = async (get: (key: string) => Promise<unknown>, keys: string[]): Promise<Record<string, unknown>> => {
  const values: Record<string, unknown> = {};
  for (const key of keys) values[key] = await get(key);
  return values;
};

const readViewSettings = async (): Promise<ViewSettings> =>
  parseViewSettings(
    await read(
      (k) => orca.settings.get(k),
      ['pullRequests', 'changesLayout', 'changesClick', 'fileIcons', 'bookmarkPathDisplay'],
    ),
  );

let autoRefresh: ReturnType<typeof setTimeout> | undefined;
const stopAutoRefresh = (): void => {
  clearTimeout(autoRefresh);
  autoRefresh = undefined;
};
/** Starts the automatic refresh over with the current setting. */
const restartAutoRefresh = (sec: unknown): void => {
  stopAutoRefresh();
  if (typeof sec !== 'number' || sec <= 0) return;
  // setTimeout re-armed at the end of each round: if a round lasts longer than the interval they do not overlap.
  const arm = (): void => {
    const timer = setTimeout(() => {
      void refresh().finally(() => {
        // Hiding or showing the panel during the round has replaced this timer.
        if (autoRefresh === timer) arm();
      });
    }, sec * 1000);
    autoRefresh = timer;
  };
  arm();
};

// Orca keeps the page of a hidden panel (`whenHidden`): what a new page would read again is read when it is shown.
const showing = latest();
const shownChanged = async (shown: boolean): Promise<void> => {
  const current = showing();
  if (!shown) {
    stopAutoRefresh();
    return;
  }
  const values = await readViewSettings();
  const sec = await orca.settings.get('refreshSeconds');
  if (!current()) return;
  dispatch({ type: 'viewSettings', values });
  restartAutoRefresh(sec);
  await refresh();
};

// startup: saved preferences, first load, events, auto-refresh
void (async () => {
  const { hidden, skipSeen, selected, scroll, reposScroll, closed, ...prefs } = parsePrefs(
    await read(
      (k) => orca.storage.get(k),
      [
        'onlyDirty',
        'hidden',
        'skipSeen',
        'repoView',
        'tab',
        'tabOrder',
        'bookmarks',
        'bookmarksChanged',
        'changesBookmarked',
        'allBookmarks',
        'sort',
        'graphRemotes',
        'fileView',
        'reposR',
        'paneR',
        'view',
      ],
    ),
  );
  const viewSettings = await readViewSettings();
  const workspaces = parseWorkspaces(await orca.storage.get('workspaces'));
  dispatch({
    type: 'start',
    values: {
      ...prefs,
      ...viewSettings,
      hidden: new Set(hidden),
      skipSeen: new Set(skipSeen),
      closed: new Set(closed),
      workspaces,
      selected,
      restoreScroll: selected === undefined ? undefined : scroll,
      restoreReposScroll: reposScroll,
    },
  });
  holdScroll({ scroll: scroll ?? 0, reposScroll: reposScroll ?? 0 });
  await refresh();
  // Capture: the panes scroll, and scroll events do not bubble.
  app.addEventListener('scroll', saveView, true);
  orca.plugin.on('trust.changed', ({ paths }) => trustChanged(paths));
  let debounce: ReturnType<typeof setTimeout> | undefined;
  orca.on('workspace.changed', ({ context }) => {
    void showActiveWorkspace(context?.workspaceId);
    clearTimeout(debounce);
    debounce = setTimeout(() => void refresh(), 300);
  });
  restartAutoRefresh(await orca.settings.get('refreshSeconds'));
  watchShown((shown) => void shownChanged(shown));
})();
