import type { OrcaWorkerApi } from 'orca/worker';

import type { AgentTarget } from '../../protocol/protocol';

import { agentTargetsOf } from '../../core/repo/agents';

import type { HandlerContext } from './context';

export const agentTargets = async (orca: OrcaWorkerApi): Promise<{ agents: readonly AgentTarget[]; chats: number }> => {
  const { agents } = await orca.host.call('agents.list', {});
  return agentTargetsOf(
    agents.map((a) => ({
      terminalId: a.terminalId ?? undefined,
      title: a.title ?? undefined,
      agent: a.agent ?? undefined,
      state: a.state,
    })),
  );
};

export const registerAgents = ({ orca }: HandlerContext): void => {
  orca.panels.handle('agents.targets', () => agentTargets(orca));
};
