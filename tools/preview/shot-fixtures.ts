// The scenarios of the store screenshots (tools/brand/shots.ts). Everything in them is made up.
import type { ChangedFile, GraphCommit, RepoStatus } from '../../src/protocol/protocol';

import { ROOT, base, commit, repo, selected, type Scenario } from './fixtures';

const REPOS: RepoStatus[] = [
  repo('api', {
    branch: 'feat/rate-limit',
    upstream: 'origin/feat/rate-limit',
    ahead: 2,
    staged: 2,
    unstaged: 2,
    untracked: 1,
    lastCommitSubject: 'feat: limit requests per client',
  }),
  repo('web', { upstream: 'origin/main', behind: 3, lastCommitSubject: 'fix: keep the menu open on reload' }),
  repo('mobile', { branch: 'release/2.4', upstream: 'origin/release/2.4', unstaged: 1 }),
  repo('infra', { upstream: 'origin/main', ahead: 1, lastCommitSubject: 'chore: raise the pool size' }),
  repo('docs', { upstream: 'origin/main', lastCommitSubject: 'docs: describe the session lifetime' }),
];

const FILES: Record<string, ChangedFile[]> = {
  api: [
    { path: 'src/limit/bucket.ts', statusLetter: 'A', changeGroup: 'staged' },
    { path: 'src/limit/middleware.ts', statusLetter: 'M', changeGroup: 'staged' },
    { path: 'src/routes/login.ts', statusLetter: 'M', changeGroup: 'unstaged' },
    { path: 'src/server.ts', statusLetter: 'M', changeGroup: 'unstaged' },
    { path: 'docs/limits.md', statusLetter: '?', changeGroup: 'untracked' },
  ],
  mobile: [{ path: 'src/screens/Settings.tsx', statusLetter: 'M', changeGroup: 'unstaged' }],
};

const TREE = [
  'docs/limits.md',
  'src/limit/bucket.ts',
  'src/limit/middleware.ts',
  'src/routes/login.ts',
  'src/routes/logout.ts',
  'src/index.ts',
  'src/server.ts',
  'package.json',
  'README.md',
  'tsconfig.json',
];

const GRAPH: GraphCommit[] = [
  commit('c9e41ab', ['8b2f0cd'], 2, 'feat: limit requests per client', [
    { name: 'feat/rate-limit', kind: 'head', current: true },
  ]),
  commit('8b2f0cd', ['51ad7e9'], 6, 'test: cover the refill window'),
  commit('a07c3f2', ['3de9b14', '77f1c08'], 20, "Merge branch 'fix/login-redirect'", [
    { name: 'main', kind: 'head' },
    { name: 'origin/main', kind: 'remote' },
  ]),
  commit('3de9b14', ['51ad7e9'], 26, 'docs: describe the session lifetime'),
  commit('51ad7e9', ['1c4a6b3'], 30, 'feat: add the token bucket', [
    { name: 'origin/feat/rate-limit', kind: 'remote' },
  ]),
  commit('77f1c08', ['1c4a6b3'], 40, 'fix: keep the redirect after login'),
  commit('1c4a6b3', ['e52d9a7'], 60, 'refactor: split the auth module', [{ name: 'v1.2.0', kind: 'tag' }]),
  commit('e52d9a7', ['04bb8c1'], 90, 'chore: update dependencies'),
  commit('04bb8c1', [], 120, 'feat: initial commit'),
];

const handlers: Scenario['handlers'] = {
  ...base(REPOS),
  'repo.files': ({ path }) => {
    const files = FILES[path.slice(ROOT.length + 1)] ?? [];
    return { files, total: files.length };
  },
  'repo.tree': () => ({ paths: TREE, dirs: [], total: TREE.length }),
  'repo.graph': () => ({ commits: GRAPH, head: 'c9e41ab', hasMore: false }),
  'commit.detail': () => ({
    body: '',
    files: [
      { path: 'src/limit/bucket.ts', statusLetter: 'A' },
      { path: 'src/limit/middleware.ts', statusLetter: 'M' },
      { path: 'src/server.ts', statusLetter: 'M' },
    ],
  }),
};

const BOOKMARKS = {
  [`${ROOT}/api`]: ['src/limit/', 'src/server.ts', 'README.md'],
  [`${ROOT}/web`]: ['package.json', 'src/app/routes.tsx'],
  [`${ROOT}/mobile`]: ['src/screens/Settings.tsx'],
  [`${ROOT}/infra`]: ['terraform/main.tf'],
  [`${ROOT}/docs`]: ['guides/', 'README.md'],
};

// The files of each repo, so that every bookmark exists and the folders have something in them.
const BOOKMARKED_TREES: Record<string, string[]> = {
  api: TREE,
  web: ['package.json', 'src/app/routes.tsx'],
  mobile: ['src/screens/Settings.tsx'],
  infra: ['terraform/main.tf'],
  docs: ['README.md', 'guides/setup.md', 'guides/deploy.md'],
};

export const SHOT_SCENARIOS = {
  shotChanges: {
    title: 'Store screenshot: repos and changes',
    storage: selected('api', 'changes'),
    settings: { fileIcons: 'material' },
    handlers,
  },
  shotExplorer: {
    title: 'Store screenshot: explorer',
    storage: selected('api', 'explorer', { bookmarks: { [`${ROOT}/api`]: ['src/server.ts'] } }),
    settings: { fileIcons: 'material' },
    handlers,
    // Open src, then its two folders.
    click: [
      '.list > details.dir:nth-of-type(2) > summary',
      'details.dir[open] details.dir:not([open]) > summary',
      'details.dir[open] details.dir:not([open]) > summary',
    ],
  },
  shotBookmarks: {
    title: 'Store screenshot: bookmarks of all repos',
    storage: selected('api', 'changes', { allBookmarks: true, bookmarks: BOOKMARKS }),
    settings: { fileIcons: 'material' },
    handlers: {
      ...handlers,
      'repo.tree': ({ path }) => {
        const paths = BOOKMARKED_TREES[path.slice(ROOT.length + 1)] ?? [];
        return { paths, dirs: [], total: paths.length };
      },
    },
  },
  shotGraph: {
    title: 'Store screenshot: commit graph',
    storage: selected('api', 'graph', {
      view: { selected: `${ROOT}/api`, scroll: 0, closed: ['pane:repos'] },
    }),
    settings: { fileIcons: 'material' },
    handlers,
    click: '.grow:not(.unc)',
  },
} satisfies Record<string, Scenario>;

export const SHOT_DIFF = {
  title: 'api · src/limit/middleware.ts',
  file: 'src/limit/middleware.ts',
  diff: [
    'diff --git a/src/limit/middleware.ts b/src/limit/middleware.ts',
    '--- a/src/limit/middleware.ts',
    '+++ b/src/limit/middleware.ts',
    '@@ -1,14 +1,19 @@',
    " import type { Handler } from '../server';",
    "+import { take } from './bucket';",
    ' ',
    '-const LIMIT = 100;',
    '+const LIMIT = 60;',
    '+const WINDOW_MS = 60_000;',
    ' ',
    ' export const limit = (next: Handler): Handler => {',
    '   return async (request) => {',
    '-    const count = await hits(request.ip);',
    '-    if (count > LIMIT) {',
    "-      return new Response('Too many requests', { status: 429 });",
    '+    const bucket = take(request.ip, { limit: LIMIT, windowMs: WINDOW_MS });',
    '+    if (!bucket.ok) {',
    "+      return new Response('Too many requests', {",
    '+        status: 429,',
    "+        headers: { 'retry-after': String(bucket.retryAfter) },",
    '+      });',
    '     }',
    '     return next(request);',
    '   };',
    ' };',
    '',
  ].join('\n'),
};
