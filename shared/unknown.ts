export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export const errorField = (e: unknown, key: string): unknown => (isRecord(e) ? e[key] : undefined);

export const errorText = (e: unknown, key: string): string | undefined => {
  const value = errorField(e, key);
  return typeof value === 'string' ? value : undefined;
};

export const errorMessage = (e: unknown): string => String(errorField(e, 'message') ?? e);

export const only = <T>(list: readonly T[]): T | null => (list.length === 1 ? (list[0] ?? null) : null);
