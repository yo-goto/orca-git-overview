import { S } from './state';
import { h } from './dom';

export const app = h('div', { id: 'app' });

/** Salva repo selezionato, scroll e sezioni chiuse: il pannello viene ricreato al cambio tab di Orca. */
let saveTimer: number | undefined;

export function saveView(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void orca.storage.set('view', {
      selected: S.selected,
      scroll: app.scrollTop,
      closed: [...S.closed],
    });
  }, 250);
}

type Pref = 'onlyDirty' | 'repoView' | 'tab' | 'bookmarksChanged' | 'graphRemotes' | 'fileView' | 'paneR' | 'sort';

export function setPref<K extends Pref>(key: K, value: (typeof S)[K]): void {
  S[key] = value;
  void orca.storage.set(key, value);
}
