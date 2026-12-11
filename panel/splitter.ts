import { dragPane, stepPane } from '../core/panel/place';

import { h } from './dom';
import { setPref } from './persist';
import { t, S, dispatch } from './state';

const MIN_PANE = 80;

/** Draggable divider: moves the height share between list and detail (constant sum); saves on release. */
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
    if (dragPane({ start: l0, moved: 0, total, minPx: MIN_PANE }) === undefined) return;
    const move = (e: PointerEvent) => {
      const next = dragPane({ start: l0, moved: e.clientY - y0, total, minPx: MIN_PANE });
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
