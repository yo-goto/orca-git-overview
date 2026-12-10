import { isShownBranch } from '../../shared/present';
import { type Branch, type RepoStatus } from '../../src/protocol';
import { call } from '../rpc';
import { t, S, render } from '../state';
import { h, btn } from '../dom';
import { section } from '../section';
import { refresh, select } from '../loaders';

export async function doSwitch(repo: RepoStatus, b: Branch): Promise<void> {
  S.switchNote = { ok: true, message: t('switchRunning') };
  render();
  const r = await call('Switch', 'repo.switch', {
    path: repo.path,
    branch: b.name,
    remote: b.remote,
  });
  S.switchNote = r;
  if (!r) return render();
  if (r.ok) {
    S.target = null;
    await refresh();
    await select(repo.path);
    S.switchNote = r; // select() riparte da zero e azzera la nota
  }
  render();
}

export function branchItem(b: Branch): HTMLElement {
  const tg = S.target;
  const cur = isShownBranch(b, tg);
  return h(
    'div',
    {
      class: 'item' + (cur ? ' cur' : ''),
      onclick: () => {
        S.target = b.current ? null : b;
        render();
      },
    },
    h('div', { class: 'title' }, b.name),
    h('div', { class: 'desc' }, [b.current ? t('current') : '', b.track].filter(Boolean).join(' · ')),
  );
}

export function viewBranches(repo: RepoStatus): HTMLElement {
  const local = S.branches.filter((b) => !b.remote);
  const remote = S.branches.filter((b) => b.remote);
  const tg = S.target;
  return h(
    'div',
    { class: 'stack' },
    S.switchNote && h('div', { class: 'note ' + (S.switchNote.ok ? 'ok' : 'err') }, S.switchNote.message),
    tg &&
      h(
        'div',
        { class: 'row between confirm' },
        h('span', {}, t('switchTo', { name: tg.name })),
        h(
          'span',
          { class: 'row' },
          btn('Switch', () => void doSwitch(repo, tg), 'primary'),
          btn(t('cancel'), () => {
            S.target = null;
            render();
          }),
        ),
      ),
    section('b:local', t('localBranches'), h('div', { class: 'list' }, ...local.map(branchItem)), true, local.length),
    section(
      'b:remote',
      t('remoteBranches'),
      h('div', { class: 'list' }, ...remote.map(branchItem)),
      false,
      remote.length,
    ),
    h('div', { class: 'muted' }, t('remotesHint')),
  );
}
