import type { Check, CheckState, PrCommit, PrFailure, PrFile, PrOutcome, PullRequest } from '../../protocol/protocol';

import { viewedKey } from '../../core/panel/model';
import { openOutcomeNotice } from '../../core/panel/present';
import { checkSummary, countChecks, lineTotals, pullRequestStatus, type PullRequestStatus } from '../../core/pr';
import type { SemanticStatus } from '../../core/status';

import { btn, h, iconBtn, keepFromRow, muted, statusClass } from '../dom';
import { fileList, fileViewToggle, remoteView } from '../file-list';
import { duration, fmtDate } from '../format';
import { assertNever } from '../never';
import { call, req } from '../rpc';
import { section } from '../section';
import { t, S, dispatch, msg } from '../state';

const statusText = (status: PullRequestStatus): string => {
  switch (status) {
    case 'draft':
      return t('prStatusDraft');
    case 'open':
      return t('prStatusOpen');
    case 'closed':
      return t('prStatusClosed');
    case 'merged':
      return t('prStatusMerged');
    default:
      return assertNever(status);
  }
};

const failureText = (reason: PrFailure, error: string): string => {
  switch (reason) {
    case 'disabled':
      return t('prDisabled');
    case 'gh-missing':
      return t('prGhMissing');
    case 'unauthenticated':
      return t('prUnauthenticated');
    case 'no-pull-request':
      return t('prNone');
    case 'unreadable':
      return t('prUnreadable', { msg: error });
    case 'failed':
      return t('prFailed', { msg: error });
    default:
      return assertNever(reason);
  }
};

const openLink = async (url: string): Promise<void> => {
  const result = await orca.shell?.openExternal(url).catch(() => undefined);
  if (result?.opened !== true) dispatch({ type: 'notice', notice: t('prLinkBlocked', { url }) });
};

const statusLine = (pr: PullRequest): HTMLElement =>
  h(
    'div',
    { class: 'hstack' },
    h('span', { class: 'chip' }, statusText(pullRequestStatus(pr))),
    h('span', { class: 'desc mono pr-branches' }, `${pr.baseRefName} ← ${pr.headRefName}`),
    h(
      'span',
      { class: 'pr-open' },
      iconBtn({ icon: 'external', title: t('tipOpenPr'), onclick: () => void openLink(pr.url) }),
    ),
  );

/** The title of the pull request, kept above the scrolling sections. */
export const prLead = (): readonly Node[] => {
  if (!S.prEnabled || S.pr.type !== 'ready' || !S.pr.value.ok) return [];
  const { pr } = S.pr.value;
  const title = `${pr.title} #${pr.number}`;
  return [h('div', {}, h('div', { class: 'title', title }, title), statusLine(pr))];
};

const classed = (cls: string, el: HTMLElement): HTMLElement => {
  el.classList.add(cls);
  return el;
};

const descriptionSection = (pr: PullRequest): HTMLElement =>
  classed(
    'pr-description',
    section({
      key: 'pr:description',
      title: t('prSectionDescription'),
      openByDefault: false,
      content: () =>
        pr.body.trim() === ''
          ? muted(t('prNoDescription'))
          : h(
              'div',
              {},
              h('div', { class: 'pr-body' }, pr.body),
              h(
                'span',
                { class: 'pr-description-open' },
                btn({ label: t('prOpenDescription'), onclick: () => void openDescription(pr) }),
              ),
            ),
    }),
  );

const CHECK_LOOK: Readonly<Record<CheckState, { readonly icon: string; readonly status: SemanticStatus }>> = {
  failing: { icon: '✕', status: 'danger' },
  pending: { icon: '●', status: 'warn' },
  passing: { icon: '✓', status: 'ok' },
};

const checkRow = ({ name, state, url, seconds }: Check): HTMLElement => {
  const { icon, status } = CHECK_LOOK[state];
  const label = name === '' ? t('prCheckUnnamed') : name;
  return h(
    'div',
    {
      class: 'row pr-check',
      title: label,
      ...(url !== undefined && { onclick: () => void openLink(url) }),
    },
    h(
      'div',
      { class: 'title frow' },
      h('span', { class: statusClass('st', status) }, icon),
      h('span', { class: 'fname' }, label),
      seconds !== undefined && h('span', { class: 'cnt' }, duration(seconds)),
    ),
  );
};

const checksHeading = (checks: readonly Check[]): HTMLElement => {
  const n = countChecks(checks);
  const part = (count: number, state: CheckState, text: 'prChecksFailed' | 'prChecksRunning' | 'prChecksPassed') =>
    count > 0 && h('span', { class: statusClass('st', CHECK_LOOK[state].status) }, t(text, { n: count }));
  // The passed count is noise next to something that needs attention.
  const quiet = n.failing === 0 && n.pending === 0;
  return h(
    'span',
    { class: 'hstack pr-summary' },
    checks.length === 0 && h('span', { class: 'dim' }, t('prChecksNone')),
    part(n.failing, 'failing', 'prChecksFailed'),
    part(n.pending, 'pending', 'prChecksRunning'),
    quiet && part(n.passing, 'passing', 'prChecksPassed'),
  );
};

const checksSection = (checks: readonly Check[]): HTMLElement => {
  const summary = checkSummary(checks);
  const attention = summary === 'failing' || summary === 'pending';
  return classed(
    'pr-checks',
    section({
      // `section` remembers a toggle relative to the default, which follows the result of the checks.
      key: attention ? 'pr:checks:attention' : 'pr:checks:quiet',
      title: t('prSectionChecks'),
      openByDefault: attention,
      extra: [checksHeading(checks)],
      content: () => h('div', { class: 'list' }, ...checks.map(checkRow)),
    }),
  );
};

const lineCounts = ({ additions, deletions }: Pick<PrFile, 'additions' | 'deletions'>): HTMLElement =>
  h(
    'span',
    { class: 'pr-lines mono' },
    h('span', { class: statusClass('st', 'ok') }, `+${additions}`),
    h('span', { class: statusClass('st', 'danger') }, `−${deletions}`),
  );

const headerViewToggle = (): HTMLElement => {
  const toggle = fileViewToggle();
  for (const button of toggle.querySelectorAll('button')) keepFromRow(button);
  return toggle;
};

const isViewed = (pr: PullRequest, file: PrFile): boolean =>
  S.prViewing.get(viewedKey(pr.id, file.path)) ?? file.viewed === 'viewed';

const setViewed = async (pr: PullRequest, file: string, viewed: boolean): Promise<void> => {
  const path = S.selected;
  if (path === undefined || S.prViewing.has(viewedKey(pr.id, file))) return;
  dispatch({ type: 'prViewing', id: pr.id, file, viewed });
  const outcome = await req('pr.file.viewed', { path, url: pr.url, id: pr.id, file, viewed }, 40_000).catch(
    (e: unknown) => ({ ok: false as const, error: msg(e) }),
  );
  dispatch({ type: 'prViewed', id: pr.id, file, ok: outcome.ok });
  if (!outcome.ok) dispatch({ type: 'notice', notice: t('prViewedFailed', { msg: outcome.error }) });
};

const viewedBox = (pr: PullRequest, file: PrFile): HTMLElement => {
  const viewed = isViewed(pr, file);
  const box = h(
    'button',
    {
      class: 'pr-viewed',
      role: 'checkbox',
      'aria-checked': String(viewed),
      'aria-label': t('tipViewed'),
      title: t('tipViewed'),
      onclick: () => void setViewed(pr, file.path, !viewed),
    },
    viewed ? '✓' : '',
  );
  keepFromRow(box);
  return box;
};

const changedMark = (pr: PullRequest, file: PrFile): HTMLElement | false =>
  file.viewed === 'changed' &&
  !isViewed(pr, file) &&
  h('span', { class: `pr-summary ${statusClass('st', 'warn')}`, title: t('tipFileChanged') }, t('prFileChanged'));

const filesSection = (pr: PullRequest): HTMLElement =>
  classed(
    'pr-files',
    section({
      key: 'pr:files',
      title: t('prSectionFiles'),
      extra: [
        lineCounts(lineTotals(pr.files)),
        headerViewToggle(),
        h(
          'span',
          { class: 'cnt' },
          t('prViewedCount', { n: pr.files.filter((file) => isViewed(pr, file)).length, total: pr.files.length }),
        ),
      ],
      content: () =>
        pr.files.length === 0
          ? muted(t('prNoFiles'))
          : fileList(pr.files, {
              scope: 'pr',
              isSelected: () => false,
              onSelect: (file) => void openPrDiff(pr, file.path),
              actions: (file) => [changedMark(pr, file), lineCounts(file), viewedBox(pr, file)],
            }),
    }),
  );

// `gh pr view` lists at most this many commits.
const GH_COMMIT_LIMIT = 100;

const commitRow = ({ oid, headline, author, time }: PrCommit): HTMLElement =>
  h(
    'div',
    { class: 'pr-commit', title: headline },
    h('div', { class: 'title' }, headline),
    h(
      'div',
      { class: 'desc' },
      [oid.slice(0, 7), author, time === undefined ? '' : fmtDate(time)].filter((part) => part !== '').join(' · '),
    ),
  );

const commitsSection = (commits: readonly PrCommit[], unpushed: number | undefined): HTMLElement => {
  const count = commits.length >= GH_COMMIT_LIMIT ? `${GH_COMMIT_LIMIT}+` : String(commits.length);
  return classed(
    'pr-commits',
    section({
      key: 'pr:commits',
      title: t('prSectionCommits'),
      openByDefault: false,
      extra: [
        unpushed !== undefined &&
          unpushed > 0 &&
          h('span', { class: `pr-summary ${statusClass('st', 'warn')}` }, t('prCommitsUnpushed', { n: unpushed })),
        h('span', { class: 'cnt' }, count),
      ],
      content: () => h('div', { class: 'list' }, ...commits.map(commitRow)),
    }),
  );
};

const openDescription = async (pr: PullRequest): Promise<void> => {
  const path = S.selected;
  if (path === undefined) return;
  const result = await call(
    'pr.description.open',
    { path, number: pr.number },
    { label: t('prSectionDescription'), timeoutMs: 40_000 },
  );
  if (result && !result.opened) dispatch({ type: 'notice', notice: openOutcomeNotice(result, path, t) });
};

const openPrDiff = async (pr: PullRequest, file: string): Promise<void> => {
  const path = S.selected;
  if (path === undefined) return;
  const result = await call(
    'pr.diff.open',
    { path, number: pr.number, base: pr.baseRefOid, head: pr.headRefOid, file },
    { label: t('lblDiff'), timeoutMs: 40_000 },
  );
  if (result && !result.opened) dispatch({ type: 'notice', notice: openOutcomeNotice(result, path, t) });
};

const outcomeView = (outcome: PrOutcome): HTMLElement => {
  if (!outcome.ok) return muted(failureText(outcome.reason, outcome.error));
  const { pr, unpushed } = outcome;
  return h(
    'div',
    {},
    unpushed === undefined
      ? muted(t('prHeadUnknown'))
      : unpushed > 0
        ? h('div', { class: 'notice warn' }, t('prUnpushed', { n: unpushed }))
        : undefined,
    descriptionSection(pr),
    checksSection(pr.checks),
    commitsSection(pr.commits, unpushed),
    filesSection(pr),
  );
};

export const viewPr = (): HTMLElement => (S.prEnabled ? remoteView(S.pr, outcomeView) : muted(t('prDisabled')));
