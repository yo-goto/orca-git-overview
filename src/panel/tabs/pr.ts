import type { CheckSummary, PrFailure, PrOutcome, PullRequest } from '../../protocol/protocol';

import { openOutcomeNotice } from '../../core/panel/present';
import { pullRequestStatus, type PullRequestStatus } from '../../core/pr';

import { h, muted } from '../dom';
import { remoteView } from '../file-list';
import { assertNever } from '../never';
import { call } from '../rpc';
import { t, S, dispatch } from '../state';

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

const checksText = (checks: CheckSummary): string | undefined => {
  switch (checks) {
    case 'none':
      return undefined;
    case 'pending':
      return t('prChecksPending');
    case 'passing':
      return t('prChecksPassing');
    case 'failing':
      return t('prChecksFailing');
    default:
      return assertNever(checks);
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

const pullRequest = (pr: PullRequest): HTMLElement =>
  h(
    'div',
    { class: 'row', title: pr.url },
    h('div', { class: 'title' }, `#${pr.number} ${pr.title}`),
    h(
      'div',
      { class: 'desc' },
      [statusText(pullRequestStatus(pr)), checksText(pr.checks), `${pr.headRefName} → ${pr.baseRefName}`]
        .filter((part) => part !== undefined)
        .join(' · '),
    ),
  );

const openPrDiff = async (pr: PullRequest, file: string): Promise<void> => {
  const path = S.selected;
  if (path === undefined) return;
  const result = await call(
    'pr.diff.open',
    { path, number: pr.number, file },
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
    pullRequest(pr),
    unpushed === undefined
      ? muted(t('prHeadUnknown'))
      : unpushed > 0
        ? h('div', { class: 'notice warn' }, t('prUnpushed', { n: unpushed }))
        : undefined,
    pr.files.length === 0
      ? muted(t('prNoFiles'))
      : h(
          'div',
          { class: 'list' },
          ...pr.files.map((file) =>
            h(
              'div',
              { class: 'row pr-file', title: file, onclick: () => void openPrDiff(pr, file) },
              h('div', { class: 'title frow' }, h('span', { class: 'fname' }, file)),
            ),
          ),
        ),
  );
};

export const viewPr = (): HTMLElement => (S.prEnabled ? remoteView(S.pr, outcomeView) : muted(t('prDisabled')));
