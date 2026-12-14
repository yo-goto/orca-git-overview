import { type AgentTarget } from '../protocol/protocol';

import { menuPosition, pointMenuPosition } from '../core/panel/place';
import { nonEmpty } from '../core/text';

import { type Child, h } from './dom';
import { t } from './state';

let closeMenu: (() => void) | undefined;

export type Popup = {
  menu: HTMLElement;
  close: () => void;
  reposition: () => void;
};

// oxfmt-ignore
export type Place =
  | { anchor: HTMLElement }
  | { x: number; y: number; back: HTMLElement | undefined };

export const openPopup = (place: Place, label: string, children: Child[]): Popup => {
  closeMenu?.();
  const back = 'anchor' in place ? place.anchor : place.back;
  const close = (): void => {
    menu.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', close);
    closeMenu = undefined;
  };
  const outside = (e: Event): void => {
    if (!(e.target instanceof Node) || !menu.contains(e.target)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.isComposing) return;
    e.stopPropagation();
    close();
    back?.focus();
  };
  const menu = h('div', { class: 'menu', role: 'menu', 'aria-label': label }, ...children);
  document.body.append(menu);
  const reposition = (): void => {
    const size = { width: menu.offsetWidth, height: menu.offsetHeight };
    const view = { width: innerWidth, height: innerHeight };
    const at =
      'anchor' in place
        ? menuPosition(place.anchor.getBoundingClientRect(), size, view)
        : pointMenuPosition(place, size, view);
    menu.style.left = `${at.left}px`;
    menu.style.top = `${at.top}px`;
  };
  reposition();
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', close);
  closeMenu = close;
  menu.querySelector('button')?.focus();
  return { menu, close, reposition };
};

export const showAgentMenu = (
  anchor: HTMLElement,
  agents: readonly AgentTarget[],
  pick: (a: AgentTarget) => void,
): void => {
  const { close } = openPopup({ anchor }, t('pickAgent'), [
    h('div', { class: 'menu-head' }, t('pickAgent')),
    ...agents.map((a) =>
      h(
        'button',
        {
          class: 'menu-item',
          role: 'menuitem',
          onclick: () => {
            close();
            pick(a);
          },
        },
        h('span', { class: 'menu-label' }, nonEmpty(a.title) ?? nonEmpty(a.agent) ?? a.terminalId),
        a.title !== undefined &&
          a.title !== '' &&
          a.agent !== undefined &&
          a.agent !== '' &&
          h('span', { class: 'desc' }, a.agent),
      ),
    ),
  ]);
};
