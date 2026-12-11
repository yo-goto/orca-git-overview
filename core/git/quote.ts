const C_ESCAPES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  '\\': 92,
};

/**
 * Toglie il quoting in stile C che git applica ai percorsi con `"`, `\`, tab, newline o
 * caratteri di controllo (anche con `core.quotepath=false`). I percorsi non quotati restano uguali.
 */
export const unquoteC = (s: string): string => {
  if (s.length < 2 || !s.startsWith('"') || !s.endsWith('"')) return s;
  const enc = new TextEncoder();
  const bytes = [...s.slice(1, -1).matchAll(/\\([0-7]{1,3})|\\(.)|([^\\]+)/gs)].flatMap(
    ([, oct, ch, text]): readonly number[] => {
      if (oct !== undefined) return [parseInt(oct, 8) & 0xff];
      const escape = ch === undefined ? undefined : C_ESCAPES[ch];
      if (escape !== undefined) return [escape];
      if (ch !== undefined) return [...enc.encode(ch)];
      return [...enc.encode(text)];
    },
  );
  return new TextDecoder().decode(new Uint8Array(bytes));
};
