export const PATH_DISPLAYS = ['start', 'middle', 'initials'] as const;
export type PathDisplay = (typeof PATH_DISPLAYS)[number];

type Form = 'whole' | 'initial' | 'omitted';

type Forms = readonly Form[];

const GAP = '…';

/** A dot folder keeps its dot: `.claude` is `.c`. */
const initialOf = (name: string): string =>
  Array.from(name)
    .slice(0, name.startsWith('.') ? 2 : 1)
    .join('');

const tokensOf = (names: readonly string[], forms: Forms): readonly string[] =>
  names.flatMap((name, i) => {
    if (forms[i] === 'omitted') return forms[i - 1] === 'omitted' ? [] : [GAP];
    return [forms[i] === 'initial' ? initialOf(name) : name];
  });

type Match = (token: string, name: string) => boolean;

/** Whether the shown text could also stand for `names`: a gap stands for one folder or more. */
const couldShow = (tokens: readonly string[], names: readonly string[], match: Match): boolean => {
  const [token, ...rest] = tokens;
  const [name, ...others] = names;
  if (token === undefined || name === undefined) return token === name;
  if (token !== GAP) return match(token, name) && couldShow(rest, others, match);
  return couldShow(rest, others, match) || couldShow(tokens, others, match);
};

type Shown = {
  readonly names: readonly string[];
  readonly peers: readonly (readonly string[])[];
  readonly match: Match;
};

/** Brings folders back until no other path reads the same. */
const distinct = (shown: Shown, forms: Forms): readonly string[] => {
  const tokens = tokensOf(shown.names, forms);
  const rival = shown.peers.find((peer) => couldShow(tokens, peer, shown.match));
  if (!rival) return tokens;
  const hidden = forms.flatMap((form, i) => (form === 'whole' ? [] : [i]));
  const back = hidden.find((i) => shown.names[i] !== rival[i]) ?? hidden[0];
  if (back === undefined) return tokens;
  return distinct(
    shown,
    forms.map((form, i) => (i === back ? 'whole' : form)),
  );
};

/** The forms to try after the full path, from the longest to the shortest. */
const steps = (length: number, mode: PathDisplay): readonly Forms[] => {
  const where = (form: (i: number) => Form): Forms => Array.from({ length }, (_, i) => form(i));
  const counts = Array.from({ length: length - 1 }, (_, i) => i + 1);
  const leafOnly = where((i) => (i < length - 1 ? 'omitted' : 'whole'));
  switch (mode) {
    case 'start':
      return counts.map((n) => where((i) => (i < n ? 'omitted' : 'whole')));
    case 'middle':
      return [...counts.slice(0, -1).map((n) => where((i) => (i > 0 && i <= n ? 'omitted' : 'whole'))), leafOnly];
    case 'initials':
      return length > 1 ? [...counts.map((n) => where((i) => (i < n ? 'initial' : 'whole'))), leafOnly] : [];
  }
};

const namesOf = (path: string): readonly string[] => path.replace(/\/$/, '').split('/');

/**
 * The ways to show `path`, the full one first and then shorter and shorter; the last name is always whole.
 * None of them reads like a way to show one of the `peers`.
 */
export const pathCandidates = (path: string, peers: readonly string[], mode: PathDisplay): readonly string[] => {
  const names = namesOf(path);
  const slash = path.endsWith('/') ? '/' : '';
  const own = names.join('/');
  const shown: Shown = {
    names,
    peers: peers.map(namesOf).filter((peer) => peer.join('/') !== own),
    match: (token, name) => token === name || (mode === 'initials' && token === initialOf(name)),
  };
  const shorter = steps(names.length, mode).map((forms) => `${distinct(shown, forms).join('/')}${slash}`);
  return [...new Set([path, ...shorter])];
};
