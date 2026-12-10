// oxfmt-ignore
export type Remote<T> =
  | { readonly type: 'loading' }
  | { readonly type: 'ready'; readonly value: T }
  | { readonly type: 'failed'; readonly message: string };

export const LOADING = { type: 'loading' } as const;

export const reloading = <T>(r: Remote<T>): Remote<T> => (r.type === 'ready' ? r : LOADING);

export const loaded = <T>(value: T): Remote<T> => ({ type: 'ready', value });

export const failed = <T>(r: Remote<T>, message: string): Remote<T> =>
  r.type === 'ready' ? r : { type: 'failed', message };
