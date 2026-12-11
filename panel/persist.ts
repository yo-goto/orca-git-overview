import { type Pref, type Prefs } from '../core/panel/model';

import { h } from './dom';
import { S, dispatch } from './state';

export const app = h('div', { id: 'app' });

/** Saves the selected repo, scroll and closed sections: the panel is recreated when Orca switches tab. */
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
