// HTML panel (DOM) of Repo Deck: repos, changes with side-by-side diff, branches, history.
import { parsePrefs, parseViewSettings } from '../core/panel/prefs';

import { h } from './dom';
import { refresh, select, trustChanged } from './loaders';
import { app, holdScroll, paneBody, saveView } from './persist';
import { probe, applyColorScheme, draw } from './render';
import { S, dispatch, dispatchQuietly, activeRepos, render, setRenderer } from './state';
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

// startup: saved preferences, first load, events, auto-refresh
void (async () => {
  const read = async (get: (key: string) => Promise<unknown>, keys: string[]): Promise<Record<string, unknown>> => {
    const values: Record<string, unknown> = {};
    for (const key of keys) values[key] = await get(key);
    return values;
  };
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
  const settings = await read(
    (k) => orca.settings.get(k),
    ['pullRequests', 'changesLayout', 'changesClick', 'fileIcons', 'bookmarkPathDisplay'],
  );
  dispatch({
    type: 'start',
    values: {
      ...prefs,
      ...parseViewSettings(settings),
      hidden: new Set(hidden),
      skipSeen: new Set(skipSeen),
      closed: new Set(closed),
    },
  });
  holdScroll({ scroll: scroll ?? 0, reposScroll: reposScroll ?? 0 });
  await refresh();
  const repos = paneBody('repos');
  if (repos && reposScroll !== undefined) repos.scrollTop = reposScroll;
  if (selected !== undefined && activeRepos().some((r) => r.path === selected)) {
    dispatchQuietly({ type: 'restoreScroll', scroll });
    await select(selected);
  }
  // Capture: the panes scroll, and scroll events do not bubble.
  app.addEventListener('scroll', saveView, true);
  let debounce: ReturnType<typeof setTimeout> | undefined;
  orca.plugin.on('trust.changed', ({ paths }) => trustChanged(paths));
  orca.on('workspace.changed', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void refresh(), 300);
  });
  const sec = await orca.settings.get('refreshSeconds');
  if (typeof sec === 'number' && sec > 0) {
    // setTimeout re-armed at the end of each round: if a round lasts longer than the interval they do not overlap.
    const tick = (): void => {
      void refresh().finally(() => setTimeout(tick, sec * 1000));
    };
    setTimeout(tick, sec * 1000);
  }
})();
