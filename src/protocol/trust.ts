export const TRUST_SCOPES = ['repo', 'tree', 'repository'] as const;
export type TrustScope = (typeof TRUST_SCOPES)[number];

// oxfmt-ignore
type RevocationTarget =
  | { readonly scope: 'repo' | 'tree'; readonly path: string }
  | { readonly scope: 'repository'; readonly path: string; readonly commonDir: string };

export type Revocation = RevocationTarget & { readonly worktrees?: readonly string[] };
