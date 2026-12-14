import type { PluginRequests as Requests } from 'orca';

import { dispatch, msg, render } from './state';

export type ReqInput<K extends keyof Requests> = Requests[K] extends { input: infer I } ? I : void;

type ReqOutput<K extends keyof Requests> = Requests[K] extends { output: infer O } ? O : never;

type Bridge = {
  request: <T>(name: string, input?: unknown, opts?: { timeoutMs?: number }) => Promise<T>;
};

let generation = 0;

export const invalidateRequests = (): void => {
  generation++;
};

export const req = async <K extends keyof Requests>(
  name: K,
  input?: ReqInput<K>,
  timeoutMs?: number,
): Promise<ReqOutput<K>> => {
  const bridge: Bridge = orca.plugin;
  const before = generation;
  const result = await bridge.request<ReqOutput<K>>(
    name,
    input,
    timeoutMs !== undefined && timeoutMs !== 0 ? { timeoutMs } : undefined,
  );
  if (before !== generation && !name.startsWith('trust.')) throw new Error('repository trust changed');
  return result;
};

type CallOptions = { readonly label: string; readonly timeoutMs?: number };

export const call = async <K extends keyof Requests>(
  name: K,
  input: ReqInput<K>,
  { label, timeoutMs }: CallOptions,
): Promise<ReqOutput<K> | undefined> => {
  try {
    return await req(name, input, timeoutMs);
  } catch (e) {
    dispatch({ type: 'notice', notice: `${label}: ${msg(e)}` });
    render();
    return undefined;
  }
};
