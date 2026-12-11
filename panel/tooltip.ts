import { tipPosition } from '../core/panel/place';
import { h } from './dom';

// Tooltip proprio: il `title` nativo non compare nel pannello di Orca. Delega su qualunque [title].
export const tip = h('div', { class: 'tip' });

let tipTimer: number | undefined;

export const hideTip = (): void => {
  clearTimeout(tipTimer);
  tip.style.display = 'none';
};
document.addEventListener('mouseover', (e) => {
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[title],[data-tip]') : undefined;
  hideTip();
  if (!el) return;
  const text = el.getAttribute('title');
  if (text !== null && text !== '') {
    el.dataset.tip = text;
    el.removeAttribute('title');
  } // evita il doppio tooltip nativo
  if (el.dataset.tip === undefined || el.dataset.tip === '') return;
  tipTimer = window.setTimeout(() => {
    tip.textContent = el.dataset.tip ?? '';
    tip.style.display = 'block';
    const r = el.getBoundingClientRect();
    const size = { width: tip.offsetWidth, height: tip.offsetHeight };
    const at = tipPosition(r, size, { width: window.innerWidth, height: window.innerHeight });
    tip.style.left = `${at.left}px`;
    tip.style.top = `${at.top}px`;
  }, 350);
});
document.addEventListener('mouseout', hideTip);
document.addEventListener('pointerdown', hideTip);
