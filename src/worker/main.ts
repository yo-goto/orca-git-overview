import type { OrcaWorkerApi } from 'orca/worker';

import { registerAgents } from './handlers/agents';
import { registerFinding } from './handlers/finding';
import { registerOpening } from './handlers/opening';
import { registerPr } from './handlers/pr';
import { registerReading } from './handlers/reading';
import { registerRepos } from './handlers/repos';
import { registerWriting } from './handlers/writing';
import { createRegistry } from './registry';
import { createStatusBar } from './status-bar';

export { system } from './system';

const STATUS_BAR_POLL_MS = 120_000;

const activate = (orca: OrcaWorkerApi): void => {
  const registry = createRegistry(orca);
  const updateStatusBar = createStatusBar(orca, registry);
  const context = { orca, registry, updateStatusBar };
  for (const register of [
    registerRepos,
    registerReading,
    registerWriting,
    registerOpening,
    registerFinding,
    registerAgents,
    registerPr,
  ])
    register(context);

  // Periodic update (read-only: `git status`, no fetch) even with the panel closed.
  void updateStatusBar();
  setInterval(() => void updateStatusBar(), STATUS_BAR_POLL_MS);
};

export default activate;
