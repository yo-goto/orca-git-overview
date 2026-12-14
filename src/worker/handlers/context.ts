import type { OrcaWorkerApi } from 'orca/worker';

import type { Registry } from '../registry';
import type { UpdateStatusBar } from '../status-bar';

/** What the handlers share. */
export type HandlerContext = {
  readonly orca: OrcaWorkerApi;
  readonly registry: Registry;
  readonly updateStatusBar: UpdateStatusBar;
};
