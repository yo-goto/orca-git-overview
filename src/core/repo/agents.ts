import type { AgentTarget } from '../../protocol/protocol';

export type ListedAgent = {
  readonly terminalId: string | undefined;
  readonly title: string | undefined;
  readonly agent: string | undefined;
  readonly state: string;
};

/** Agents the panel can send to (those in a terminal), and how many run only as a chat. */
export const agentTargetsOf = (
  agents: readonly ListedAgent[],
): { readonly agents: readonly AgentTarget[]; readonly chats: number } => {
  const targets = agents.flatMap(({ terminalId, title, agent, state }) =>
    terminalId !== undefined && terminalId !== ''
      ? [{ terminalId, ...(title === undefined ? {} : { title }), ...(agent === undefined ? {} : { agent }), state }]
      : [],
  );
  return { agents: targets, chats: agents.length - targets.length };
};
