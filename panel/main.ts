// Pannello HTML (DOM) di Git Overview: repo, modifiche con diff affiancato, branch, storico.
import { resolveLang } from '../core/i18n/i18n';
import { parsePrefs, parseViewSettings } from '../core/panel/prefs';
import { setLang, S, dispatch, activeRepos, render, setRenderer } from './state';
import { h } from './dom';
import { app, saveView } from './persist';
import { tip } from './tooltip';
import { refresh, select } from './loaders';
import { probe, applyColorScheme, draw } from './render';
import { STYLE } from './style';

document.body.append(app, probe, tip);
setRenderer(draw);
// Orca cambia le variabili del tema sul frame già aperto: si rilegge senza aspettare un render.
new MutationObserver(() => {
  const before = document.documentElement.dataset.theme;
  applyColorScheme();
  if (S.fileIcons && document.documentElement.dataset.theme !== before) render();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['style', 'class'],
});
document.head.append(h('style', {}, STYLE));

// avvio: preferenze salvate, primo caricamento, eventi, auto-refresh
void (async () => {
  const read = async (get: (key: string) => Promise<unknown>, keys: string[]): Promise<Record<string, unknown>> => {
    const values: Record<string, unknown> = {};
    for (const key of keys) values[key] = await get(key);
    return values;
  };
  const { hidden, selected, scroll, closed, ...prefs } = parsePrefs(
    await read(
      (k) => orca.storage.get(k),
      [
        'onlyDirty',
        'hidden',
        'repoView',
        'tab',
        'bookmarks',
        'bookmarksChanged',
        'sort',
        'graphRemotes',
        'fileView',
        'paneR',
        'view',
      ],
    ),
  );
  const settings = await read((k) => orca.settings.get(k), ['language', 'changesLayout', 'changesClick', 'fileIcons']);
  setLang(resolveLang(settings.language, navigator.language));
  dispatch({
    type: 'start',
    values: { ...prefs, ...parseViewSettings(settings), hidden: new Set(hidden), closed: new Set(closed) },
  });
  render();
  await refresh();
  if (selected !== undefined && activeRepos().some((r) => r.path === selected)) {
    dispatch({ type: 'restoreScroll', scroll });
    await select(selected);
  }
  app.addEventListener('scroll', saveView);
  let debounce: ReturnType<typeof setTimeout> | undefined;
  orca.on('workspace.changed', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void refresh(), 300);
  });
  const sec = await orca.settings.get('refreshSeconds');
  if (typeof sec === 'number' && sec > 0) {
    // setTimeout riarmato a fine giro: se un giro dura più dell'intervallo non si sovrappongono.
    const tick = (): void => {
      void refresh().finally(() => setTimeout(tick, sec * 1000));
    };
    setTimeout(tick, sec * 1000);
  }
})();
