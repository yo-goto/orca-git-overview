import { dragPane, stepPane } from '../core/panel/place';
import { t, S, dispatch } from './state';
import { h } from './dom';
import { setPref } from './persist';

const MIN_PANE = 80;

/** Divisore trascinabile: sposta la quota di altezza tra lista e dettaglio (somma costante); salva al rilascio. */
export const splitter = (list: HTMLElement, detail: HTMLElement): HTMLElement => {
  const bar = h('div', {
    class: 'vsplit',
    title: t('tipSplitter'),
    role: 'separator',
    'aria-orientation': 'horizontal',
    tabindex: 0,
  });
  const resize = (): void => {
    list.style.flex = `${S.paneR} 1 0`;
    detail.style.flex = `${1 - S.paneR} 1 0`;
  };
  bar.addEventListener('keydown', (ev) => {
    const next = stepPane(S.paneR, ev.key);
    if (next === undefined) return;
    ev.preventDefault();
    setPref('paneR', next);
    resize();
  });
  bar.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    bar.setPointerCapture(ev.pointerId);
    const y0 = ev.clientY;
    const l0 = list.offsetHeight;
    const total = l0 + detail.offsetHeight;
    if (dragPane(l0, 0, total, MIN_PANE) === undefined) return;
    const move = (e: PointerEvent) => {
      const next = dragPane(l0, e.clientY - y0, total, MIN_PANE);
      if (next === undefined) return;
      dispatch({ type: 'pane', ratio: next });
      resize();
    };
    const end = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', end);
      bar.removeEventListener('pointercancel', end);
      setPref('paneR', S.paneR);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  });
  return bar;
};
