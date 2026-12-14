import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

export const CANVAS = { width: 1600, height: 1000 } as const;
const MARGIN = 40;
const BACKGROUND = '#ffb020';
const INK = '#1d2340';
const STAR = INK;
const BACK_CARD = '#ffd98a';
const MIDDLE_CARD = '#ffebbd';
const ROW = '#c3c9d8';
const STAMP_KEY = 'brand-source';
const PNG_SIGNATURE_LENGTH = 8;

export type Box = {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};
type Size = { readonly width: number; readonly height: number };

const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

type Line = { readonly box: string; readonly y: number; readonly size: number; readonly value: string };

const line = ({ box, y, size, value }: Line, attrs = `fill="${INK}"`) =>
  `<text data-box="${box}" x="90" y="${y}" font-family="Helvetica Neue, Helvetica, Arial" font-size="${size}" ${attrs}>${escapeXml(value)}</text>`;

const star = (cx: number, cy: number, r: number) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = ((36 * i - 90) * Math.PI) / 180;
    const q = i % 2 === 0 ? r : r * 0.52;
    return `${(cx + q * Math.cos(angle)).toFixed(1)},${(cy + q * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${points}" fill="${STAR}" stroke="${STAR}" stroke-width="${(r * 0.22).toFixed(1)}" stroke-linejoin="round"/>`;
};

type Deck = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly stroke: number;
  readonly pivotY: number;
};

// Three fanned cards; `front` is drawn on the top one.
const cards = (deck: Deck, front: string) => {
  const { x, y, width, height, radius, stroke, pivotY } = deck;
  const card = (angle: number, fill: string, content = '') =>
    `<g transform="rotate(${angle} ${x + width / 2} ${pivotY})"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${BACKGROUND}" stroke-width="${stroke}"/>${content}</g>`;
  return card(-27, BACK_CARD) + card(0, MIDDLE_CARD) + card(27, '#fff', front);
};

// A card with a star and two rows of text, as on the icon.
const repoCard = (deck: Deck) => {
  const { x, y, width, height } = deck;
  const rows = [0.53, 0.715]
    .map(
      (k) =>
        `<rect x="${x + width * 0.22}" y="${y + height * k}" width="${width * 0.56}" height="${height * 0.092}" rx="${height * 0.046}" fill="${ROW}"/>`,
    )
    .join('');
  return cards(deck, star(x + width / 2, y + height * 0.3, width * 0.256) + rows);
};

const ICON_DECK: Deck = { x: 138, y: 79, width: 212, height: 306, radius: 33, stroke: 16, pivotY: 466 };
const TAB_DECK: Deck = { x: 148, y: 82, width: 216, height: 312, radius: 34, stroke: 22, pivotY: 460 };
const COVER_DECK: Deck = { x: 1022, y: 251, width: 300, height: 433, radius: 45, stroke: 22, pivotY: 796 };

type Frame = Size & { readonly viewBox: Size };

const document = ({ width, height, viewBox }: Frame, body: readonly string[]) =>
  [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${viewBox.width} ${viewBox.height}">`,
    ...body,
    '</svg>\n',
  ].join('\n');

const SQUARE = { width: 512, height: 512 } as const;

export const iconSvg = (): string =>
  document({ ...SQUARE, viewBox: SQUARE }, [
    `<rect width="512" height="512" fill="${BACKGROUND}"/>`,
    repoCard(ICON_DECK),
  ]);

// Shown at tab size: rounded corners and a larger star without the rows.
export const tabIconSvg = (): string =>
  document({ width: 128, height: 128, viewBox: SQUARE }, [
    `<rect width="512" height="512" rx="112" fill="${BACKGROUND}"/>`,
    `<g transform="translate(256 256) scale(0.9) translate(-256 -256)">${cards(TAB_DECK, star(256, 208, 70))}</g>`,
  ]);

export const coverSvg = (name: string): string =>
  document({ ...CANVAS, viewBox: CANVAS }, [
    `<rect width="${CANVAS.width}" height="${CANVAS.height}" fill="${BACKGROUND}"/>`,
    `<g data-box="cards">${repoCard(COVER_DECK)}</g>`,
    line({ box: 'name', y: 450, size: 130, value: name }, `font-weight="800" fill="${INK}"`),
    line({ box: 'tagline-1', y: 555, size: 60, value: 'Every repo in your' }),
    line({ box: 'tagline-2', y: 630, size: 60, value: 'workspace, on one deck.' }),
  ]);

export const stampOf = (svg: string): string => createHash('sha256').update(svg).digest('hex');

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const layoutProblems = (boxes: readonly Box[], canvas: Size): string[] => {
  if (boxes.length === 0) return ['nothing was measured'];
  const outside = boxes
    .filter(
      (b) =>
        b.x < MARGIN ||
        b.y < MARGIN ||
        b.x + b.width > canvas.width - MARGIN ||
        b.y + b.height > canvas.height - MARGIN,
    )
    .map((b) => `${b.name} is outside the safe area`);
  const pairs = boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter((b) => overlaps(a, b))
      .map((b) => `${a.name} overlaps ${b.name}`),
  );
  return [...outside, ...pairs];
};

export const pngSize = (png: Buffer): Size => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

const chunks = (png: Buffer) => {
  const found: Buffer[] = [];
  for (let at = PNG_SIGNATURE_LENGTH; at < png.length;) {
    const end = at + 12 + png.readUInt32BE(at);
    found.push(png.subarray(at, end));
    at = end;
  }
  return found;
};

const isStamp = (chunk: Buffer) => chunk.toString('latin1', 4, 8 + STAMP_KEY.length) === `tEXt${STAMP_KEY}`;

export const readStamp = (png: Buffer): string | undefined =>
  chunks(png)
    .find(isStamp)
    ?.subarray(8 + STAMP_KEY.length + 1, -4)
    .toString('latin1');

export const withStamp = (png: Buffer, stamp: string): Buffer => {
  const body = Buffer.from(`tEXt${STAMP_KEY}\0${stamp}`, 'latin1');
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(body.length - 4, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  const [header, ...rest] = chunks(png).filter((c) => !isStamp(c));
  if (header === undefined) throw new Error('not a PNG');
  return Buffer.concat([png.subarray(0, PNG_SIGNATURE_LENGTH), header, chunk, ...rest]);
};
