import { type Pref, type Prefs } from '../core/panel/model';
import { type PaneId } from '../core/panel/panes';
import { type Tab } from '../core/panel/prefs';
import { storedWorkspaces, type PaneScroll } from '../core/panel/workspace-state';

import { h } from './dom';
import { S, dispatch, dispatchQuietly } from './state';

export const app = h('div', { id: 'app' });

/** The scroll container of a pane: `repos`, `repo` or `commit`. */
export const paneBody = (id: PaneId): HTMLElement | undefined =>
  app.querySelector<HTMLElement>(`.pane-${id} > .pane-body`) ?? undefined;

let held: PaneScroll = { scroll: 0, reposScroll: 0 };

/** The scroll of the panes while the all bookmarks view stands in for them. */
export const holdScroll = (scroll: PaneScroll): void => {
  held = scroll;
};

export const paneScroll = (): PaneScroll =>
  S.allBookmarks ? held : { scroll: paneBody('repo')?.scrollTop ?? 0, reposScroll: paneBody('repos')?.scrollTop ?? 0 };

/** Saves the selected repo, scrolls and closed sections: the panel is recreated when Orca switches tab. */
let saveTimer: number | undefined;

export const saveView = (): void => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const scroll = paneScroll();
    void orca.storage.set('view', {
      ...(S.selected === undefined ? {} : { selected: S.selected }),
      ...scroll,
      closed: [...S.closed],
    });
    if (S.workspaceId === undefined) return;
    dispatchQuietly({ type: 'workspaceSaved', scroll });
    void orca.storage.set(
      'workspaces',
      storedWorkspaces(S.workspaces).map((w) => ({ ...w, closed: [...w.closed] })),
    );
  }, 250);
};

export const setPref = <K extends Exclude<Pref, 'tabOrder'>>(key: K, value: (typeof S)[K]): void => {
  const values: Prefs = { [key]: value };
  dispatch({ type: 'pref', values });
  void orca.storage.set(key, value);
  if (key === 'tab') saveView();
};

/** Saves a share of the splitter without redrawing, which would replace the bar being held or focused. */
export const setPaneShare = (key: 'reposR' | 'paneR', value: number): void => {
  dispatchQuietly({ type: 'pref', values: { [key]: value } });
  void orca.storage.set(key, value);
};

export const setTabOrder = (order: readonly Tab[]): void => {
  dispatch({ type: 'pref', values: { tabOrder: order } });
  void orca.storage.set('tabOrder', [...order]);
};
