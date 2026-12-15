import { readPullRequest } from '../gh';

import type { HandlerContext } from './context';

export const registerPr = ({ registry }: HandlerContext): void => {
  registry.handle('repo.pr', async ({ path }) => readPullRequest(await registry.assertRepo(path)));
};
