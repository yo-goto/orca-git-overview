import { menuBlocks, ROW_ACTIONS, type RowAction } from '../core/panel/rowmenu';

import { h } from './dom';
import { openPopup, type Popup } from './menu';

export type MenuAction = {
  readonly label: string;
  readonly title?: string;
  readonly danger?: boolean;
  /** An action that goes on inside the menu keeps `popup` open; the others close it first. */
  readonly run: (popup: Popup) => void;
};

export type RowActions = Readonly<Partial<Record<RowAction, MenuAction | undefined>>>;

export const menuButton = ({ label, title, danger, run }: MenuAction, popup: () => Popup): HTMLElement =>
  h(
    'button',
    { class: `menu-item ${danger === true ? 'danger' : ''}`, role: 'menuitem', title, onclick: () => run(popup()) },
    h('span', { class: 'menu-label' }, label),
  );

/** An item that closes the menu, then acts. */
export const closing = (action: Omit<MenuAction, 'run'>, run: () => void): MenuAction => ({
  ...action,
  run: (popup) => {
    popup.close();
    run();
  },
});

/** The context menu of a row or folder. With nothing to offer, the event is left alone. */
export const openRowMenu = (e: MouseEvent, head: string, actions: RowActions): void => {
  const blocks = menuBlocks(ROW_ACTIONS.filter((id) => actions[id] !== undefined));
  if (blocks.length === 0) return;
  e.preventDefault();
  e.stopPropagation();
  const back = e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined;
  const popup: Popup = openPopup({ x: e.clientX, y: e.clientY, back }, head, [
    h('div', { class: 'menu-head' }, head),
    ...blocks.flatMap((block, i) => [
      i > 0 && h('div', { class: 'menu-sep', role: 'separator' }),
      ...block.flatMap((id) => {
        const action = actions[id];
        return action ? [menuButton(action, () => popup)] : [];
      }),
    ]),
  ]);
};
