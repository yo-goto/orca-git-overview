export type SemanticStatus = 'ok' | 'warn' | 'info' | 'danger' | 'conflict' | 'retyped';

const STATUS_LETTERS = ['M', 'A', '?', 'D', 'R', 'C', 'U', 'T'] as const;
type StatusLetter = (typeof STATUS_LETTERS)[number];

const LETTER_STATUS: Readonly<Record<StatusLetter, SemanticStatus>> = {
  M: 'warn',
  A: 'ok',
  '?': 'ok',
  D: 'danger',
  R: 'info',
  C: 'info',
  U: 'conflict',
  T: 'retyped',
};

const isStatusLetter = (statusLetter: string): statusLetter is StatusLetter =>
  STATUS_LETTERS.some((c) => c === statusLetter);

export const statusOfLetter = (statusLetter: string): SemanticStatus | undefined =>
  isStatusLetter(statusLetter) ? LETTER_STATUS[statusLetter] : undefined;
