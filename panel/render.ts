import { lastSegment } from '../shared/repotree';
import { themeOf } from '../shared/place';
import { sourceText } from '../shared/present';
import { t, S, activeRepos, groupName, render } from './state';
import { type Child, h, iconBtn } from './dom';
import { app } from './persist';
import { hideTip } from './tooltip';
import { refresh } from './loaders';
import { SKIP_KEYS, viewRepos, setRepoView, trustBtn } from './repo-list';
import { fetchAll, viewSummary } from './header';
import { viewDetail } from './detail';

export const probe = h('div', { style: 'display:none' });

/** Dice al frame se il tema è scuro o chiaro (scrollbar, select e checkbox di sistema): dedotto dalla luminanza dello sfondo. */
export function applyColorScheme(): void {
  probe.style.background = 'var(--orca-background)'; // il body usa color-mix: il valore calcolato non è un semplice rgb()
  const theme = themeOf(getComputedStyle(probe).backgroundColor);
  if (!theme) return;
  const root = document.documentElement;
  if (root.dataset.theme === theme) return; // evita di riattivare l'osservatore sotto
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
}

export function draw(): void {
  hideTip();
  const scroll = app.scrollTop;
  applyColorScheme();
  const hiddenN = S.repos.length - activeRepos().length;
  if (hiddenN === 0) S.showHidden = false;
  const parts: Child[] = [
    S.root &&
      h(
        'div',
        {
          class: 'group',
          title: t('tipRootDir', { root: S.root, source: sourceText(S.source, t) }),
        },
        h('b', { class: 'trunc' }, groupName()),
        h('span', { class: 'muted trunc' }, sourceText(S.source, t)),
      ),
    h(
      'div',
      { class: 'row between' },
      viewSummary(),
      h(
        'span',
        { class: 'row' },
        iconBtn('refresh', t('tipRefresh'), () => void refresh()),
        iconBtn('download', t('tipFetch', { group: groupName(), n: activeRepos().length }), () => void fetchAll()),
      ),
    ),
    h(
      'div',
      { class: 'row between' },
      h(
        'label',
        { class: 'row' },
        h('input', {
          type: 'checkbox',
          checked: S.onlyDirty,
          onchange: (e: Event) => {
            S.onlyDirty = (e.target as HTMLInputElement).checked;
            void orca.storage.set('onlyDirty', S.onlyDirty);
            render();
          },
        }),
        t('onlyDirty'),
      ),
      h(
        'span',
        { class: 'row' },
        hiddenN > 0 &&
          h(
            'button',
            {
              class: 'btn' + (S.showHidden ? ' primary' : ''),
              title: t('tipShowHidden'),
              onclick: () => {
                S.showHidden = !S.showHidden;
                render();
              },
            },
            t('hiddenCount', { n: hiddenN }),
          ),
        iconBtn('list', t('tipRepoFlat'), () => setRepoView('flat'), S.repoView === 'flat'),
        iconBtn('tree', t('tipRepoTree'), () => setRepoView('tree'), S.repoView === 'tree'),
      ),
    ),
    S.failure && h('div', { class: 'note err' }, S.failure),
    S.skipped.length > 0 &&
      h(
        'div',
        { class: 'note warn' },
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'fill' }, t('skippedRepos', { n: S.skipped.length })),
          S.root &&
            S.skipped.some((r) => r.reason === 'outside-trusted') &&
            trustBtn(S.root, t('trustFolder', { name: lastSegment(S.root) })),
        ),
        ...S.skipped.map((r) =>
          h(
            'div',
            { class: 'row' },
            h(
              'span',
              { class: 'trunc fill', title: r.path },
              `${r.name}: ${t(SKIP_KEYS[r.reason], { detail: r.detail })}`,
            ),
            r.reason === 'outside-trusted' && trustBtn(r.path, t('lblTrust')),
          ),
        ),
      ),
    S.note &&
      h(
        'div',
        {
          class: 'note warn',
          title: t('tipDismiss'),
          onclick: () => {
            S.note = '';
            render();
          },
        },
        S.note,
      ),
    viewRepos(),
    h('hr'),
    viewDetail(),
  ];
  const focused = document.activeElement as HTMLTextAreaElement | null;
  const keep = focused?.id ? { id: focused.id, start: focused.selectionStart, end: focused.selectionEnd } : null;
  app.replaceChildren(...parts.filter((c): c is Node => !!c));
  app.scrollTop = scroll;
  const again = keep && (document.getElementById(keep.id) as HTMLTextAreaElement | null);
  if (again) {
    again.focus({ preventScroll: true });
    if (keep.start !== null && keep.start !== undefined) again.setSelectionRange(keep.start, keep.end);
  }
  // Ripristino dello scroll salvato: il contenuto cresce man mano che arrivano i file, quindi si riapplica finché non ha finito.
  if (S.restoreScroll !== null) {
    app.scrollTop = S.restoreScroll;
    if (!S.filesLoading) S.restoreScroll = null;
  }
}
