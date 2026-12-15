import type { Key, Translate } from '../i18n/i18n';

export type ElapsedUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

// oxfmt-ignore
export type Elapsed =
  | { readonly unit: 'now' }
  | { readonly unit: ElapsedUnit; readonly n: number };

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const UNIT_MS: Readonly<Record<ElapsedUnit, number>> = {
  minute: MINUTE,
  hour: 60 * MINUTE,
  day: DAY,
  week: 7 * DAY,
  month: 30 * DAY,
  year: 365 * DAY,
};

const LARGEST_FIRST: readonly ElapsedUnit[] = ['year', 'month', 'week', 'day', 'hour', 'minute'];

/** The largest whole unit that fits in the time since `at`. A time in the future, or under a minute ago, is `now`. */
export const elapsedSince = (now: number, at: number): Elapsed => {
  const diff = now - at;
  const unit = LARGEST_FIRST.find((u) => diff >= UNIT_MS[u]);
  return unit === undefined ? { unit: 'now' } : { unit, n: Math.floor(diff / UNIT_MS[unit]) };
};

export const elapsedMs = (e: Elapsed): number => (e.unit === 'now' ? 0 : e.n * UNIT_MS[e.unit]);

export const unitMs = (unit: ElapsedUnit): number => UNIT_MS[unit];

const ELAPSED_KEY: Readonly<Record<ElapsedUnit, Key>> = {
  minute: 'agoMinute',
  hour: 'agoHour',
  day: 'agoDay',
  week: 'agoWeek',
  month: 'agoMonth',
  year: 'agoYear',
};

export const elapsedText = (e: Elapsed, t: Translate): string =>
  e.unit === 'now' ? t('agoNow') : t(ELAPSED_KEY[e.unit], { n: e.n });
