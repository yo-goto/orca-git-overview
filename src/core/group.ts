/** Groups `items` by `key`, keeping the order in which each key first appears and the order inside each group. */
export const groupBy = <T>(items: readonly T[], key: (item: T) => string): ReadonlyMap<string, readonly T[]> => {
  const indexed = items.map((item, i) => ({ item, i, k: key(item) }));
  const sorted = [...indexed].sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i));
  const starts = sorted.flatMap((e, i) => (i === 0 || sorted[i - 1]?.k !== e.k ? [i] : []));
  const runs = starts.map((start, j) => sorted.slice(start, starts[j + 1] ?? sorted.length));
  return new Map(
    [...runs]
      .sort((a, b) => (a[0]?.i ?? 0) - (b[0]?.i ?? 0))
      .map((run) => [run[0]?.k ?? '', run.map((e) => e.item)] as const),
  );
};
