// oxfmt-ignore
export type Remote<T> =
  | { type: 'loading' }
  | { type: 'ready'; value: T }
  | { type: 'failed'; message: string };

export const LOADING = { type: 'loading' } as const;

export const reloading = <T>(r: Remote<T>): Remote<T> => (r.type === 'ready' ? r : LOADING);

export const loaded = <T>(value: T): Remote<T> => ({ type: 'ready', value });

export const failed = <T>(r: Remote<T>, message: string): Remote<T> =>
  r.type === 'ready' ? r : { type: 'failed', message };

export function assertNever(x: never): never {
  throw new Error(`unexpected: ${JSON.stringify(x)}`);
}
