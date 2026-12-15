import type {
  Branch,
  ChangedFile,
  FileCommit,
  FileEntry,
  GraphCommit,
  GraphRef,
  ReadableRepo,
} from '../../protocol/protocol';

import { nonEmpty } from '../text';

import { unquoteC } from './quote';

export type StatusCounts = Omit<
  ReadableRepo,
  'name' | 'path' | 'error' | 'stash' | 'lastCommitAt' | 'lastCommitSubject' | 'linkedWorktree'
>;

const EMPTY_STATUS: StatusCounts = {
  branch: '',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 0,
  unstaged: 0,
  untracked: 0,
  conflicts: 0,
};

const statusLine = (r: StatusCounts, line: string): StatusCounts => {
  if (line.startsWith('# branch.head ')) {
    const h = line.slice(14);
    return { ...r, detached: h === '(detached)', branch: h };
  }
  if (line.startsWith('# branch.upstream ')) return { ...r, upstream: line.slice(18) };
  if (line.startsWith('# branch.ab ')) {
    const m = /\+(\d+) -(\d+)/.exec(line);
    return m ? { ...r, ahead: Number(m[1]), behind: Number(m[2]) } : r;
  }
  if (line.startsWith('1 ') || line.startsWith('2 '))
    return {
      ...r,
      staged: r.staged + (line[2] === '.' ? 0 : 1),
      unstaged: r.unstaged + (line[3] === '.' ? 0 : 1),
    };
  if (line.startsWith('u ')) return { ...r, conflicts: r.conflicts + 1 };
  if (line.startsWith('? ')) return { ...r, untracked: r.untracked + 1 };
  return r;
};

/** Output of `git status --porcelain=v2 --branch`. */
export const parseStatus = (out: string): StatusCounts => out.split('\n').reduce(statusLine, EMPTY_STATUS);

const ERROR_PREFIX = /^(fatal|error):\s*/i;
const GIT_PREFIX = /^(fatal|error|warning|hint):/i;

/**
 * The useful line of a git error: the first `fatal:`/`error:` (without the prefix) joined with the unprefixed lines
 * right after it (git wraps some messages), else the last non-empty line.
 */
export const gitErrorLine = (message: string): string => {
  const lines = message.split('\n').map((l) => l.trim());
  const at = lines.findIndex((l) => ERROR_PREFIX.test(l));
  if (at === -1) return lines.filter(Boolean).at(-1) ?? '';
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => l === '' || GIT_PREFIX.test(l));
  const continuation = end === -1 ? rest : rest.slice(0, end);
  return [lines[at]?.replace(ERROR_PREFIX, '') ?? '', ...continuation].join(' ');
};

type HeadCommit = { readonly parents: number; readonly message: string };

/** Output of `git log -1 --format=%P%x00%B`. */
export const parseHeadCommit = (out: string): HeadCommit => {
  const [parents = '', ...message] = out.split('\0');
  return { parents: parents.split(' ').filter(Boolean).length, message: message.join('\0').trim() };
};

const changedFiles = (line: string): readonly ChangedFile[] => {
  const t = line[0];
  if (t === 'u')
    return [{ path: unquoteC(line.split(' ').slice(10).join(' ')), statusLetter: 'U', changeGroup: 'conflict' }];
  if (t === '?') return [{ path: unquoteC(line.slice(2)), statusLetter: '?', changeGroup: 'untracked' }];
  if (t !== '1' && t !== '2') return [];
  const xy = line.slice(2, 4);
  const rest = line
    .split(' ')
    .slice(t === '1' ? 8 : 9)
    .join(' ');
  const [rawPath = '', rawOrig] = rest.split('\t');
  const path = unquoteC(rawPath);
  const orig = unquoteC(rawOrig ?? '');
  // No undefined keys: the host rejects non-JSON values.
  const origPath = orig ? { origPath: orig } : {};
  return [
    ...(xy.charAt(0) === '.'
      ? []
      : [{ path, ...origPath, statusLetter: xy.charAt(0), changeGroup: 'staged' as const }]),
    ...(xy.charAt(1) === '.'
      ? []
      : [{ path, ...origPath, statusLetter: xy.charAt(1), changeGroup: 'unstaged' as const }]),
  ];
};

export const parseFiles = (out: string): readonly ChangedFile[] => out.split('\n').flatMap(changedFiles);

export const MAX_DIFF = 400_000;

/** Truncates the diff to MAX_DIFF characters and reports whether that happened. */
export const capDiff = (full: string): { readonly diff: string; readonly truncated: boolean } => {
  const truncated = full.length > MAX_DIFF;
  return { diff: truncated ? full.slice(0, MAX_DIFF) : full, truncated };
};

export const REMOTE_REFS = 'refs/remotes/';

export const parseBranches = (out: string): readonly Branch[] => {
  return out
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      const [ref = '', short = '', upstream, track, ct, head, symref] = line.split('\t');
      if (nonEmpty(symref) !== undefined) return [];
      const remote = ref.startsWith(REMOTE_REFS);
      // git's short name is not the branch name for remote refs: `origin/x/HEAD` becomes `origin/x`
      const name = remote ? ref.slice(REMOTE_REFS.length) : short;
      const tracked = nonEmpty(upstream);
      return [
        {
          name,
          remote,
          current: head === '*',
          ...(tracked === undefined ? {} : { upstream: tracked }),
          track: track ?? '',
          ...(ct === undefined || ct === '' ? {} : { at: Number(ct) * 1000 }),
        },
      ];
    });
};

/** Output of `git log --follow --name-only` with records separated by \x01. */
export const parseFileLog = (out: string): readonly FileCommit[] => {
  return out
    .split('\x01')
    .filter((r) => r.trim())
    .flatMap((rec) => {
      const [head = '', ...files] = rec.split('\n');
      const [hash, author = '', ct, ...subj] = head.split('\t');
      const path = files.find((f) => f !== '');
      return hash !== undefined && hash !== '' && path !== undefined
        ? [{ hash, author, at: Number(ct) * 1000, subject: subj.join('\t'), path: unquoteC(path) }]
        : [];
    });
};

const ref = (raw: string, remotes: readonly string[]): readonly GraphRef[] => {
  if (raw === 'HEAD') return [];
  const current = raw.startsWith('HEAD -> ');
  const name = current ? raw.slice(8) : raw;
  if (name.startsWith('tag: ')) return [{ name: name.slice(5), kind: 'tag' }];
  if (remotes.some((r) => name === `${r}/HEAD`)) return [];
  if (remotes.some((r) => name.startsWith(`${r}/`))) return [{ name, kind: 'remote' }];
  return [{ name, kind: 'head', ...(current ? { current } : {}) }];
};

/** Decorations of `%D` ("HEAD -> develop, origin/develop, tag: v1") as typed references. */
export const parseRefs = (decor: string, remotes: readonly string[]): readonly GraphRef[] =>
  decor
    .split(', ')
    .filter(Boolean)
    .flatMap((raw) => ref(raw, remotes));

export const parseGraphLog = (out: string, remotes: readonly string[]): readonly GraphCommit[] => {
  return out
    .split('\x01')
    .filter((r) => r.trim())
    .flatMap((rec) => {
      const [hash, parents, author = '', ct, decor, ...subj] = rec.replace(/\n$/, '').split('\t');
      if (hash === undefined || hash === '') return [];
      return [
        {
          hash,
          author,
          at: Number(ct) * 1000,
          subject: subj.join('\t'),
          parents: parents === undefined || parents === '' ? [] : parents.split(' '),
          refs: parseRefs(decor ?? '', remotes),
        },
      ];
    });
};

/** Output of `git show --name-status` (R/C with two paths) as the files of a commit. */
export const parseNameStatus = (out: string): readonly FileEntry[] => {
  return out
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      const [st, ra, rb] = line.split('\t');
      if (st === undefined || st === '' || ra === undefined || ra === '') return [];
      const a = unquoteC(ra);
      const b = unquoteC(rb ?? '');
      const base = { statusLetter: st.charAt(0) };
      return [b ? { path: b, origPath: a, ...base } : { path: a, ...base }];
    });
};

/** Output of `git show --name-status --format=%x01%B%x01`: the message of the commit, then its files. */
export const parseCommitShow = (out: string): { readonly body: string; readonly files: readonly FileEntry[] } => {
  const [, body = '', files = ''] = out.split('\x01');
  return { body: body.trim(), files: parseNameStatus(files) };
};
