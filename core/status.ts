export type SemanticStatus = 'ok' | 'warn' | 'info' | 'danger' | 'conflict' | 'retyped';

const GIT_CODES = ['M', 'A', '?', 'D', 'R', 'C', 'U', 'T'] as const;
type GitCode = (typeof GIT_CODES)[number];

const CODE_STATUS: Readonly<Record<GitCode, SemanticStatus>> = {
  M: 'warn',
  A: 'ok',
  '?': 'ok',
  D: 'danger',
  R: 'info',
  C: 'info',
  U: 'conflict',
  T: 'retyped',
};

const isGitCode = (code: string): code is GitCode => GIT_CODES.some((c) => c === code);

export const statusOfCode = (code: string): SemanticStatus | undefined =>
  isGitCode(code) ? CODE_STATUS[code] : undefined;
