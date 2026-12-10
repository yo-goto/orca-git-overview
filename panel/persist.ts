import { S } from './state';
import { h } from './dom';

export const app = h('div', { id: 'app' });

/** Salva repo selezionato, scroll e sezioni chiuse: il pannello viene ricreato al cambio tab di Orca. */
export let saveTimer: number | undefined;

export function saveView(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void orca.storage.set('view', {
      selected: S.selected,
      scroll: app.scrollTop,
      closed: [...S.closed],
    });
  }, 250);
}
