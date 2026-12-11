import { GRAPH_COLOURS, UNCOMMITTED_COLOUR, type GraphLayout } from '../core/graph/layout';

const SVG_NS = 'http://www.w3.org/2000/svg';
const colourOf = (i: number, committed: boolean): string =>
  (committed ? GRAPH_COLOURS[i % GRAPH_COLOURS.length] : undefined) ?? UNCOMMITTED_COLOUR;

const svgEl = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string>>,
): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/** Draws the layout into a new <svg>. The fill of the "current" nodes is the page's background. */
export const renderGraphSvg = (layout: GraphLayout): SVGSVGElement => {
  const svg = svgEl('svg', { width: String(layout.width), height: String(layout.height) });
  for (const p of layout.paths) {
    // Halo in the background color under the line: separates strokes that cross.
    svg.append(svgEl('path', { d: p.d, fill: 'none', stroke: 'var(--orca-background)', 'stroke-width': '4' }));
    svg.append(
      svgEl('path', {
        d: p.d,
        fill: 'none',
        stroke: colourOf(p.colour, p.committed),
        'stroke-width': '2',
        ...(p.committed ? {} : { 'stroke-dasharray': '2px' }),
      }),
    );
  }
  for (const n of layout.nodes) {
    const colour = colourOf(n.colour, n.committed);
    svg.append(
      svgEl('circle', {
        cx: String(n.cx),
        cy: String(n.cy),
        r: '4',
        ...(n.current ? { fill: 'var(--orca-background)', stroke: colour, 'stroke-width': '2' } : { fill: colour }),
      }),
    );
  }
  return svg;
};
