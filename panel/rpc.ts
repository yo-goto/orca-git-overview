import type { PluginRequests as Requests } from 'orca';

import { dispatch, msg, render } from './state';

export type ReqInput<K extends keyof Requests> = Requests[K] extends { input: infer I } ? I : void;

type ReqOutput<K extends keyof Requests> = Requests[K] extends { output: infer O } ? O : never;

type Bridge = {
  request: <T>(name: string, input?: unknown, opts?: { timeoutMs?: number }) => Promise<T>;
};

export const req = <K extends keyof Requests>(
  name: K,
  input?: ReqInput<K>,
  timeoutMs?: number,
): Promise<ReqOutput<K>> => {
  const bridge: Bridge = orca.plugin;
  return bridge.request(name, input, timeoutMs !== undefined && timeoutMs !== 0 ? { timeoutMs } : undefined);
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
