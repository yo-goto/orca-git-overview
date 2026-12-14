import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';

const paeth = (a: number, b: number, c: number) => {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
};

/** Returns a reader of RGBA values for an 8-bit, non-interlaced RGB or RGBA PNG. */
export const pixelsOf = (png: Buffer): ((x: number, y: number) => number[]) => {
  const width = png.readUInt32BE(16);
  assert.equal(png[24], 8);
  assert.ok(png[25] === 2 || png[25] === 6);
  const channels = png[25] === 6 ? 4 : 3;
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT')
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = Buffer.alloc((raw.length / (stride + 1)) * stride);
  for (let i = 0; i < out.length; i++) {
    const row = Math.floor(i / stride);
    const col = i % stride;
    const left = col >= channels ? out.readUInt8(i - channels) : 0;
    const up = row > 0 ? out.readUInt8(i - stride) : 0;
    const corner = row > 0 && col >= channels ? out.readUInt8(i - stride - channels) : 0;
    const filter = raw.readUInt8(row * (stride + 1));
    const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter] ?? 0;
    out[i] = raw.readUInt8(row * (stride + 1) + 1 + col) + predicted;
  }
  return (x, y) => {
    const at = y * stride + x * channels;
    return [...out.subarray(at, at + channels), ...(channels === 3 ? [255] : [])];
  };
};
