import { type Child, btn, h } from './dom';
import { t } from './state';

type Confirm = {
  readonly text: readonly Child[];
  readonly label: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

export const confirmRow = ({ text, label, onConfirm, onCancel }: Confirm): HTMLElement =>
  h(
    'div',
    { class: 'confirm stack-confirm' },
    h('div', { class: 'confirm-text' }, ...text),
    h(
      'div',
      { class: 'hstack end' },
      btn({ label, onclick: onConfirm, cls: 'danger' }),
      btn({ label: t('cancel'), onclick: onCancel }),
    ),
  );
