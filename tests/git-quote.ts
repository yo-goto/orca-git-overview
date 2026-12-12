const C_ESCAPE: Readonly<Record<number, string>> = {
  7: 'a',
  8: 'b',
  9: 't',
  10: 'n',
  11: 'v',
  12: 'f',
  13: 'r',
  34: '"',
  92: '\\',
};

const needsEscape = (byte: number, quotePath: boolean) =>
  C_ESCAPE[byte] !== undefined || byte < 0x20 || byte === 0x7f || (quotePath && byte >= 0x80);

// git's quote_c_style: escapes `"` `\` and control bytes; other bytes >= 0x80 only with core.quotepath=true
export const quoteC = (s: string, quotePath: boolean): string => {
  const body = Array.from(s)
    .map((ch) => {
      const bytes = [...new TextEncoder().encode(ch)];
      const first = bytes[0] ?? 0;
      const escape = C_ESCAPE[first];
      if (escape !== undefined) return '\\' + escape;
      if (needsEscape(first, quotePath)) return bytes.map((b) => '\\' + b.toString(8).padStart(3, '0')).join('');
      return ch;
    })
    .join('');
  return `"${body}"`;
};

/** A path as git prints it with core.quotepath=false: quoted only when it holds a character that needs it. */
export const gitPath = (s: string): string =>
  [...new TextEncoder().encode(s)].some((b) => needsEscape(b, false)) ? quoteC(s, false) : s;
