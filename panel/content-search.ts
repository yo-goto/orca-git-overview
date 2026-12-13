import { type GrepResult, type Hit, type RepoStatus } from '../protocol/protocol';

import { isSearchable, matchRanges, MAX_HITS_PER_FILE, searchTerms, segments } from '../core/git/grep';
import { type SearchTab } from '../core/panel/listquery';
import { type ExplorerFile } from '../core/repo/explorer';

import { openFile } from './actions';
import { h, muted } from './dom';
import { remoteView } from './file-list';
import { t, S } from './state';

/** The tab shows the result of a content search instead of its list. */
export const searchingContents = (tab: SearchTab): boolean =>
  S.searchMode[tab] === 'content' && S.query[tab].trim() !== '';

type FileHits = {
  readonly repo: RepoStatus;
  readonly file: ExplorerFile;
  readonly hits: readonly Hit[];
  readonly query: string;
};

/** The lines found in a file, with the words highlighted, as the search view of an editor shows them. */
const hitLines = ({ repo, file, hits, query }: FileHits): HTMLElement => {
  const terms = searchTerms(query);
  const line = (hit: Hit): HTMLElement =>
    h(
      'div',
      { class: 'hit', title: `${file.path}:${hit.line}`, onclick: () => void openFile(repo, file) },
      h('span', { class: 'hit-ln' }, String(hit.line)),
      h(
        'span',
        { class: 'hit-text' },
        hit.cutStart && '…',
        ...segments(hit.text, matchRanges(hit.text, terms)).map((s) => (s.hit ? h('mark', {}, s.text) : s.text)),
        hit.cutEnd && '…',
      ),
    );
  return h(
    'div',
    { class: 'hits' },
    ...hits.map(line),
    hits.length >= MAX_HITS_PER_FILE && h('div', { class: 'hit-more muted' }, t('grepMoreInFile')),
  );
};

export type HitRows = {
  readonly paths: readonly string[];
  /** The lines found in the file, to show under its row. */
  readonly below: (f: ExplorerFile) => Node | undefined;
};

/**
 * The content search of `tab`: a hint until Enter, then loading, failure, no match,
 * or `found` with the files found.
 */
export const contentView = (tab: SearchTab, repo: RepoStatus, found: (rows: HitRows) => Node): HTMLElement => {
  const query = S.query[tab].trim();
  const g = S.grep[tab];
  const hint = (g === undefined || g.query !== query) && muted(t(isSearchable(query) ? 'grepHint' : 'grepTooShort'));
  const result = (r: GrepResult): HTMLElement => {
    if (!g || r.files.length === 0) return muted(t('grepNoMatch', { q: g?.query ?? query }));
    const byPath = new Map(r.files.map((f) => [f.path, f.hits]));
    const below = (f: ExplorerFile): Node | undefined => {
      const hits = byPath.get(f.path);
      return hits && hitLines({ repo, file: f, hits, query: g.query });
    };
    const rows = found({ paths: r.files.map((f) => f.path), below });
    return h('div', { class: 'stack' }, rows, r.truncated && muted(t('grepCapped')));
  };
  return h('div', { class: 'stack' }, hint, g && remoteView(g.result, result));
};
