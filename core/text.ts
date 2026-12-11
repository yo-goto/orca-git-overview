export const nonEmpty = (s: string | null | undefined): string | undefined =>
  s === undefined || s === null || s === '' ? undefined : s;
