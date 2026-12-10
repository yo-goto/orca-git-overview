import { menuPosition } from '../shared/place';
import { type AgentTarget } from '../src/protocol';
import { t } from './state';
import { h } from './dom';

let closeMenu: (() => void) | null = null;

export function showAgentMenu(anchor: HTMLElement, agents: AgentTarget[], pick: (a: AgentTarget) => void): void {
  closeMenu?.();
  const close = (): void => {
    menu.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', close);
    closeMenu = null;
  };
  const outside = (e: Event): void => {
    if (!(e.target instanceof Node) || !menu.contains(e.target)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
    anchor.focus();
  };
  const menu = h(
    'div',
    { class: 'menu', role: 'menu', 'aria-label': t('pickAgent') },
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
        h('span', { class: 'menu-label' }, a.title || a.agent || a.terminalId),
        a.title && a.agent && h('span', { class: 'desc' }, a.agent),
      ),
    ),
  );
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: hgt } = menu;
  const at = menuPosition(r, { width: w, height: hgt }, { width: innerWidth, height: innerHeight });
  menu.style.left = `${at.left}px`;
  menu.style.top = `${at.top}px`;
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', close);
  closeMenu = close;
  menu.querySelector('button')?.focus();
}
