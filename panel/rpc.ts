import { S, msg, render } from './state';

export type Requests = import('orca').PluginRequests;

export type ReqInput<K extends keyof Requests> = Requests[K] extends { input: infer I } ? I : void;

export type ReqOutput<K extends keyof Requests> = Requests[K] extends { output: infer O } ? O : never;

export const req = <K extends keyof Requests>(
  name: K,
  input?: ReqInput<K>,
  timeoutMs?: number,
): Promise<ReqOutput<K>> =>
  (
    orca.plugin as {
      request(name: string, input?: unknown, opts?: { timeoutMs?: number }): Promise<any>;
    }
  ).request(name, input, timeoutMs ? { timeoutMs } : undefined);

export async function call<K extends keyof Requests>(
  label: string,
  name: K,
  input: ReqInput<K>,
  timeoutMs?: number,
): Promise<ReqOutput<K> | null> {
  try {
    return await req(name, input, timeoutMs);
  } catch (e) {
    S.note = `${label}: ${msg(e)}`;
    render();
    return null;
  }
}
