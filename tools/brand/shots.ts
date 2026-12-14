// The store screenshots: a headline next to (or above) the plugin running on made-up data.
import { DARK } from '../preview/theme.ts';

import { BACKGROUND, CANVAS, INK, escapeXml } from './brand.ts';

type Size = { readonly width: number; readonly height: number };

export type Shot = {
  readonly path: string;
  readonly page: 'panel' | 'editor';
  readonly scenario: string;
  /** Where the headline goes: left of a narrow panel, or above a wide editor tab. */
  readonly layout: 'side' | 'top';
  readonly headline: readonly string[];
  readonly subline: readonly string[];
  /** Size in CSS pixels before scaling, so the text of the plugin stays readable. */
  readonly view: Size;
  readonly scale: number;
  /** Markup that the plugin draws only when the scenario got where it should. */
  readonly expect: string;
};

// Height kept for the headline above a wide window.
const TOP_COPY_HEIGHT = 210;

const PANEL = { view: { width: 500, height: 700 }, scale: 1.3 } as const;

export const SHOTS: readonly Shot[] = [
  {
    path: 'assets/screenshot-changes.png',
    page: 'panel',
    scenario: 'shotChanges',
    layout: 'side',
    headline: ['Every repo,', 'one panel'],
    subline: ['See what changed in each,', 'then stage and commit.'],
    ...PANEL,
    expect: 'bucket.ts',
  },
  {
    path: 'assets/screenshot-explorer.png',
    page: 'panel',
    scenario: 'shotExplorer',
    layout: 'side',
    headline: ['Browse the', 'files'],
    subline: ['A file tree that shows', 'the state of each file.'],
    ...PANEL,
    expect: 'logout.ts',
  },
  {
    path: 'assets/screenshot-bookmarks.png',
    page: 'panel',
    scenario: 'shotBookmarks',
    layout: 'side',
    headline: ['Bookmarks', 'across repos'],
    subline: ['Star files and folders,', 'find them in one list.'],
    ...PANEL,
    expect: 'routes.tsx',
  },
  {
    path: 'assets/screenshot-graph.png',
    page: 'panel',
    scenario: 'shotGraph',
    layout: 'side',
    headline: ['Follow the', 'history'],
    subline: ['A commit graph, with the', 'files of each commit.'],
    ...PANEL,
    expect: 'middleware.ts',
  },
  {
    path: 'assets/screenshot-diff.png',
    page: 'editor',
    scenario: 'shotDiff',
    layout: 'top',
    headline: ['Read the diff'],
    subline: ['Side by side or in one column, in its own tab.'],
    view: { width: 1120, height: 450 },
    scale: 1.35,
    expect: '<diffs-container',
  },
];

export const shotSrc = ({ page, scenario }: Shot): string => `${page}.html?s=${scenario}&theme=dark`;

const text = (box: string, lines: readonly string[]) =>
  `<div class="${box}" data-box="${box}">${lines.map(escapeXml).join('<br>')}</div>`;

export const shotHtml = (shot: Shot): string => {
  const { layout, headline, subline, view, scale } = shot;
  const width = view.width * scale;
  const height = view.height * scale;
  const place =
    layout === 'side'
      ? `right:70px;top:${(CANVAS.height - height) / 2}px`
      : `left:${(CANVAS.width - width) / 2}px;top:${TOP_COPY_HEIGHT + (CANVAS.height - TOP_COPY_HEIGHT - height) / 2}px`;
  return `<!doctype html><meta charset="utf-8"><style>
body { margin:0; width:${CANVAS.width}px; height:${CANVAS.height}px; overflow:hidden; background:${BACKGROUND}; color:${INK};
  font-family:'Helvetica Neue', Helvetica, Arial }
.copy { position:absolute; display:flex; flex-direction:column; gap:28px; ${layout === 'side' ? `left:80px; top:0; height:${CANVAS.height}px; justify-content:center` : 'left:0; right:0; top:48px; align-items:center; gap:8px'} }
.headline, .subline { width:max-content; white-space:nowrap }
.headline { font-size:${layout === 'side' ? 96 : 76}px; line-height:1.1; font-weight:800 }
.subline { font-size:${layout === 'side' ? 44 : 36}px; line-height:1.4 }
.window { position:absolute; ${place}; width:${width}px; height:${height}px; overflow:hidden; border-radius:20px; background:${DARK.background};
  box-shadow:0 0 0 8px ${INK}, 0 30px 60px 8px rgb(29 35 64 / 35%) }
iframe { border:0; clip-path:inset(0 round ${20 / scale}px); width:${view.width}px; height:${view.height}px; transform:scale(${scale}); transform-origin:0 0 }
</style>
<div class="copy">${text('headline', headline)}${text('subline', subline)}</div>
<div class="window" data-box="window"><iframe src="${shotSrc(shot)}"></iframe></div>
`;
};
