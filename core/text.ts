export const nonEmpty = (s: string | undefined): string | undefined => (s === undefined || s === '' ? undefined : s);
