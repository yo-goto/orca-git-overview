import { run } from './git';

export const system = {
  trash: async (path: string): Promise<void> => {
    await run('/usr/bin/trash', [path], { timeout: 60_000 });
  },
};
