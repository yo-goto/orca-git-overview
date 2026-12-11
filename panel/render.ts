import { themeOf } from '../core/panel/place';
import { S, dispatch, activeRepos } from './state';
import { type Child, h } from './dom';
import { app } from './persist';
import { hideTip } from './tooltip';
import { viewRepos } from './repo-list';
import { viewHeader } from './header';
import { viewDetail } from './detail';

export const probe = h('div', { style: 'display:none' });

const isTextField = (el: unknown): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Dice al frame se il tema è scuro o chiaro (scrollbar, select e checkbox di sistema): dedotto dalla luminanza dello sfondo. */
export const applyColorScheme = (): void => {
  probe.style.background = 'var(--orca-background)'; // il body usa color-mix: il valore calcolato non è un semplice rgb()
  const theme = themeOf(getComputedStyle(probe).backgroundColor);
  if (!theme) return;
  const root = document.documentElement;
  if (root.dataset.theme === theme) return; // evita di riattivare l'osservatore sotto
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
  // Ripristino dello scroll salvato: il contenuto cresce man mano che arrivano i file, quindi si riapplica finché non ha finito.
  if (S.restoreScroll !== undefined) {
    app.scrollTop = S.restoreScroll;
    if (S.files.type !== 'loading') dispatch({ type: 'restoreScroll', scroll: undefined });
  }
};
