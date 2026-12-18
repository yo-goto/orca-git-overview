// What the annotated images of docs/anatomy.md show. Edit this table when a part is added or renamed.
import type { SCENARIOS } from './fixtures';

export type Part = {
  /** A term of GLOSSARY.md. */
  readonly term: string;
  /** The first match is annotated. */
  readonly selector: string;
  /** Which margin holds the number. */
  readonly side: 'left' | 'right';
  /** Outline only the line at this edge of the match, for a part drawn as a pseudo-element. */
  readonly edge?: 'left';
};

export type Figure = {
  readonly name: string;
  readonly title: string;
  readonly scenario: keyof typeof SCENARIOS;
  /** Pressed in order after the scenario's own steps. */
  readonly click?: readonly string[];
  /** Height of the panel. The image is cut down to the parts unless `whole` is set. */
  readonly height: number;
  readonly whole?: true;
  readonly parts: readonly Part[];
};

export const PANEL_WIDTH = 380;

export const FIGURES: readonly Figure[] = [
  {
    name: 'regions',
    title: 'Regions',
    whole: true,
    scenario: 'changes',
    height: 760,
    parts: [
      { term: 'Panel', selector: 'body', side: 'left' },
      { term: 'Header', selector: '.header', side: 'right' },
      { term: 'Notice', selector: '.notice', side: 'left' },
      { term: 'Pane', selector: '.pane', side: 'right' },
      { term: 'Pane header', selector: '.pane-head', side: 'left' },
      { term: 'Splitter', selector: '.vsplit', side: 'right' },
      { term: 'Tab', selector: '.tab[data-tab="changes"]', side: 'left' },
      { term: 'Section', selector: '.pane-repo details:not(.dir)', side: 'right' },
      { term: 'Folder disclosure', selector: '.pane-repo details.dir > summary', side: 'left' },
      { term: 'Row', selector: '.pane-repo details.dir .row', side: 'right' },
    ],
  },
  {
    name: 'repo-markers',
    title: 'Markers on repos',
    scenario: 'changes',
    height: 760,
    parts: [
      { term: 'Status dot', selector: '.row.repo .dot', side: 'left' },
      { term: 'Count pill', selector: '.row.repo .pill', side: 'right' },
    ],
  },
  {
    name: 'file-markers',
    title: 'Markers on files',
    scenario: 'changes',
    height: 760,
    parts: [
      { term: 'Section count', selector: '.pane-repo details:not(.dir) > summary .cnt', side: 'right' },
      { term: 'Status letter', selector: '.pane-repo .status-letter', side: 'right' },
    ],
  },
  {
    name: 'summary',
    title: 'Summary chips',
    scenario: 'summaryCrowded',
    height: 260,
    parts: [{ term: 'Summary chip', selector: '.header .chip', side: 'left' }],
  },
  {
    name: 'graph',
    title: 'Graph and commit',
    scenario: 'graph',
    click: ['.grow:not(.unc)'],
    height: 760,
    parts: [{ term: 'Ref label', selector: '.ref', side: 'right' }],
  },
  {
    name: 'bookmarks',
    title: 'Staged mark',
    scenario: 'bookmarks',
    height: 620,
    parts: [{ term: 'Staged mark', selector: '.staged-mark', side: 'right' }],
  },
  {
    name: 'bookmark-filter',
    title: 'Bookmark filter',
    scenario: 'changes-bookmark-filter',
    height: 700,
    parts: [{ term: 'Bookmark filter', selector: '.pane-repo button[aria-label="Only bookmarked"]', side: 'right' }],
  },
  {
    name: 'shortened-path',
    title: 'Shortened path',
    scenario: 'bookmark-paths',
    height: 620,
    parts: [{ term: 'Shortened path', selector: '.pane-repo summary > .stitle span:not([class])', side: 'left' }],
  },
  {
    name: 'all-bookmarks',
    title: 'All bookmarks',
    scenario: 'all-bookmarks',
    height: 620,
    parts: [{ term: 'All bookmarks', selector: '.all-bookmarks', side: 'left' }],
  },
  {
    name: 'menu',
    title: 'Menus',
    scenario: 'changes',
    click: ['.row.repo button[aria-label="Repository actions"]'],
    height: 620,
    parts: [{ term: 'Menu item', selector: '.menu-item', side: 'right' }],
  },
  {
    name: 'tab-drop',
    title: 'Dragging a tab',
    scenario: 'tab-drop-before',
    height: 620,
    parts: [{ term: 'Tab drop marker', selector: '.tab[data-drop-side="before"]', side: 'left', edge: 'left' }],
  },
];

/** Terms under Screen and Markers in GLOSSARY.md that no image shows, each with the reason. */
export const EXCLUDED: Readonly<Record<string, string>> = {
  'Repo search': 'shown only after its header button is pressed',
  'Editor diff view': "Chosen in Orca's editor, which the preview does not draw.",
  'Rendered diff': 'Shown in the Git Diff tab, which these images do not cover.',
  Block: 'A part of a rendered document, not of the panel.',
};
