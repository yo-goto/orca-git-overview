import { PANE_KEYS, type PaneId, type PaneSize } from '../core/panel/panes';

import { type Child, h } from './dom';
import { saveView } from './persist';
import { dispatch, render } from './state';

export type Pane = {
  readonly id: PaneId;
  readonly size: PaneSize;
  readonly title: string | HTMLElement;
  readonly count?: number;
  /** Buttons at the end of the pane header. */
  readonly actions?: readonly Child[];
  /** Stays above the scrolling content. */
  readonly lead?: () => readonly Node[];
  readonly body: () => Node;
  /** Content with the same key keeps its scroll position across renders. */
  readonly scrollKey: string;
};

const sizeStyle = (size: PaneSize): string => {
  switch (size.type) {
    case 'collapsed':
      return 'flex:none';
    case 'fit':
      return `flex:0 1 auto;max-height:${size.maxShare * 100}%`;
    case 'fill':
      return `flex:${size.weight} 1 0`;
  }
};

export const viewPane = ({ id, size, title, count, actions = [], lead, body, scrollKey }: Pane): HTMLElement => {
  const open = size.type !== 'collapsed';
  const el = h(
    'div',
    { class: `pane pane-${id}` + (open ? '' : ' collapsed'), style: sizeStyle(size) },
    h(
      'div',
      { class: 'pane-head' },
      h(
        'button',
        {
          class: 'pane-toggle',
          'aria-expanded': String(open),
          onclick: () => {
            dispatch({ type: 'section', key: PANE_KEYS[id], closed: open });
            saveView();
            render();
          },
        },
        h('span', { class: 'pane-title' }, title),
        count !== undefined && h('span', { class: 'cnt' }, String(count)),
      ),
      ...actions,
    ),
  );
  if (!open) return el;
  if (lead) el.append(h('div', { class: 'pane-lead' }, ...lead()));
  el.append(h('div', { class: 'pane-body', 'data-scroll': scrollKey }, body()));
  return el;
};
