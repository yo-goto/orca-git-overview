import type { SkippedRepo } from '../../protocol/protocol';

export type SkippedNotice = {
  readonly skipped: readonly SkippedRepo[];
  readonly skipSeen: ReadonlySet<string>;
  readonly skippedOpen: boolean;
};

/** A dismissal covers one repo for one reason: a change of either shows the notice again. */
export const skipKey = ({ path, reason, detail }: SkippedRepo): string => JSON.stringify([path, reason, detail]);

export const noticeOpen = ({ skipped, skipSeen, skippedOpen }: SkippedNotice): boolean =>
  skipped.length > 0 && (skippedOpen || skipped.some((r) => !skipSeen.has(skipKey(r))));
