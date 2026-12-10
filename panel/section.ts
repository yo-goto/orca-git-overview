import { S } from './state';
import { type Child, h } from './dom';
import { saveView } from './persist';

/** Sezione richiudibile; `S.closed` ricorda le scelte dell'utente tra un render e l'altro. */
export function section(
  key: string,
  title: Child,
  content: Node | (() => Node),
  openByDefault = true,
  count?: number,
  extra: Child[] = [],
): HTMLElement {
  const toggled = S.closed.has(key);
  const d = h(
    'details',
    { open: openByDefault !== toggled },
    h(
      'summary',
      {},
      h('span', { class: 'stitle' }, title),
      ...extra,
      count !== undefined && h('span', { class: 'cnt' }, String(count)),
    ),
  );
  const fill = (): void => {
    if (d.open && d.childNodes.length === 1) d.append(typeof content === 'function' ? content() : content);
  };
  fill();
  d.addEventListener('toggle', () => {
    fill();
    if (d.open !== openByDefault) S.closed.add(key);
    else S.closed.delete(key);
    saveView();
  });
  return d;
}

export function dirSection(...args: Parameters<typeof section>): HTMLElement {
  const d = section(...args);
  d.classList.add('dir');
  return d;
}
