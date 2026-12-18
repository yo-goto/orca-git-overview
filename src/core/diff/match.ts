// Finds which changed file an editor document is: Orca gives a custom editor the text but never the path,
// and a request input is limited to 64 KiB, so the two sides compare digests instead of the text.

import type { TextDigest } from '../../protocol/protocol';

const stripBom = (text: string): string => (text.startsWith('\uFEFF') ? text.slice(1) : text);

/** Length and 53-bit hash (cyrb53) of the text, the byte order mark ignored. */
export const textDigest = (text: string): TextDigest => {
  const body = stripBom(text);
  // eslint-disable-next-line functional/no-let -- running state of the per-character hash
  let h1 = 0xdeadbeef;
  // eslint-disable-next-line functional/no-let -- running state of the per-character hash
  let h2 = 0x41c6ce57;
  // eslint-disable-next-line functional/no-let, functional/no-loop-statements -- files are too large to spread into an array
  for (let i = 0; i < body.length; i++) {
    const code = body.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  const a = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  const b = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return { length: body.length, hash: (4294967296 * (2097151 & b) + (a >>> 0)).toString(16) };
};

export const sameDigest = (a: TextDigest, b: TextDigest): boolean => a.length === b.length && a.hash === b.hash;

/** Whether a file of `bytes` bytes can decode to `length` UTF-16 units (1 to 3 bytes each, plus a BOM). */
export const sizeCanMatch = (bytes: number, length: number): boolean => bytes >= length && bytes <= length * 3 + 3;
