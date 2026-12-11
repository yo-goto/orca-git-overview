import { themeOf } from '../core/panel/place';

import { viewDetail } from './detail';
import { type Child, h } from './dom';
import { viewHeader } from './header';
import { app } from './persist';
import { viewRepos } from './repo-list';
import { S, dispatch, activeRepos } from './state';
import { hideTip } from './tooltip';

export const probe = h('div', { style: 'display:none' });

const isTextField = (el: unknown): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Tells the frame whether the theme is dark or light (scrollbars, selects and checkboxes of the system): inferred from the luminance of the background. */
export const applyColorScheme = (): void => {
  probe.style.background = 'var(--orca-background)'; // the body uses color-mix: the computed value is not a plain rgb()
  const theme = themeOf(getComputedStyle(probe).backgroundColor);
  if (!theme) return;
  const root = document.documentElement;
  if (root.dataset.theme === theme) return; // avoids re-triggering the observer below
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
};

export const draw = (): void => {
  hideTip();
  const scroll = app.scrollTop;
  applyColorScheme();
  const hiddenN = S.repos.length - activeRepos().length;
  if (hiddenN === 0 && S.showHidden) dispatch({ type: 'showHidden', on: false });
  const parts: Child[] = [...viewHeader(hiddenN), viewRepos(), h('hr'), viewDetail()];
  const focused = document.activeElement;
  const keep =
    isTextField(focused) && focused.id
      ? { id: focused.id, start: focused.selectionStart, end: focused.selectionEnd }
      : undefined;
  app.replaceChildren(...parts.filter((c): c is Node | string => c !== false && c !== undefined && c !== ''));
  app.scrollTop = scroll;
  const again = keep ? document.getElementById(keep.id) : undefined;
  if (keep && isTextField(again)) {
    again.focus({ preventScroll: true });
    if (typeof keep.start === 'number') again.setSelectionRange(keep.start, keep.end);
  }
  // Restore of the saved scroll: the content grows as the files arrive, so it is applied again until it is done.
  if (S.restoreScroll !== undefined) {
    app.scrollTop = S.restoreScroll;
    if (S.files.type !== 'loading') dispatch({ type: 'restoreScroll', scroll: undefined });
  }
};
