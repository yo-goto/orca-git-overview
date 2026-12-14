import { AsyncLocalStorage } from 'node:async_hooks';

type Operation = {
  readonly controller: AbortController;
  readonly paths: Set<string>;
  readonly stopped: Set<Promise<unknown>>;
};

const current = new AsyncLocalStorage<Operation>();

export const operationSignal = (): AbortSignal | undefined => current.getStore()?.controller.signal;

export const operationOptions = (): { signal?: AbortSignal } => {
  const signal = operationSignal();
  return signal ? { signal } : {};
};

export const fsIO = <T>(action: () => Promise<T>): Promise<T> => trackProcess(io(action));

export const checkOperation = (): void => operationSignal()?.throwIfAborted();

export const bindOperation = (path: string): void => {
  checkOperation();
  current.getStore()?.paths.add(path);
};

/** Checks both sides of an asynchronous boundary, including failures caught by a caller. */
export const io = async <T>(action: () => Promise<T>): Promise<T> => {
  checkOperation();
  try {
    return await action();
  } finally {
    checkOperation();
  }
};

export const trackProcess = <T>(process: Promise<T>): Promise<T> => {
  const op = current.getStore();
  op?.stopped.add(process);
  void process.finally(() => op?.stopped.delete(process)).catch(() => undefined);
  return process;
};

type Operations = {
  readonly run: <T>(path: string | undefined, action: () => Promise<T>, signal?: AbortSignal) => Promise<T>;
  readonly paths: () => string[];
  readonly abort: (matches: (path: string) => boolean) => Promise<void>;
};

export const createOperations = (): Operations => {
  const active = new Set<Operation>();
  return {
    run: async <T>(path: string | undefined, action: () => Promise<T>, signal = operationSignal()): Promise<T> => {
      const op: Operation = {
        controller: new AbortController(),
        paths: new Set(path !== undefined && path !== '' ? [path] : []),
        stopped: new Set(),
      };
      const abort = (): void => op.controller.abort(signal?.reason);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted === true) abort();
      active.add(op);
      try {
        return await current.run(op, () => io(action));
      } finally {
        signal?.removeEventListener('abort', abort);
        active.delete(op);
      }
    },
    paths: (): string[] => [...active].flatMap((op) => [...op.paths]),
    abort: async (matches: (path: string) => boolean): Promise<void> => {
      const affected = [...active].filter((op) => op.paths.size === 0 || [...op.paths].some(matches));
      for (const op of affected) op.controller.abort(new Error('repository trust revoked'));
      await Promise.allSettled(affected.flatMap((op) => [...op.stopped]));
    },
  };
};
