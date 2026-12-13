import { type Pref, type Prefs } from '../core/panel/model';
import { type PaneId } from '../core/panel/panes';

import { h } from './dom';
import { S, dispatch } from './state';

export const app = h('div', { id: 'app' });

/** The scroll container of a pane: `repos`, `repo` or `commit`. */
export const paneBody = (id: PaneId): HTMLElement | undefined =>
  app.querySelector<HTMLElement>(`.pane-${id} > .pane-body`) ?? undefined;

/** Saves the selected repo, scrolls and closed sections: the panel is recreated when Orca switches tab. */
let saveTimer: number | undefined;

export const saveView = (): void => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void orca.storage.set('view', {
      ...(S.selected === undefined ? {} : { selected: S.selected }),
      scroll: paneBody('repo')?.scrollTop ?? 0,
      reposScroll: paneBody('repos')?.scrollTop ?? 0,
      closed: [...S.closed],
    });
  }, 250);
};

export const setPref = <K extends Pref>(key: K, value: (typeof S)[K]): void => {
  const values: Prefs = { [key]: value };
  dispatch({ type: 'pref', values });
  void orca.storage.set(key, value);
};
