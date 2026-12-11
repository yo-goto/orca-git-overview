import { type Pref, type Prefs } from '../core/panel/model';
import { S, dispatch } from './state';
import { h } from './dom';

export const app = h('div', { id: 'app' });

/** Salva repo selezionato, scroll e sezioni chiuse: il pannello viene ricreato al cambio tab di Orca. */
let saveTimer: number | undefined;

export const saveView = (): void => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void orca.storage.set('view', {
      ...(S.selected === undefined ? {} : { selected: S.selected }),
      scroll: app.scrollTop,
      closed: [...S.closed],
    });
  }, 250);
};

export const setPref = <K extends Pref>(key: K, value: (typeof S)[K]): void => {
  const values: Prefs = { [key]: value };
  dispatch({ type: 'pref', values });
  void orca.storage.set(key, value);
};
