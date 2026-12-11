// Layout del grafo dei commit. Codice originale.
//
// Algoritmo: si scorrono i commit in ordine topologico (figli prima dei genitori) tenendo una lista
// di corsie; ogni corsia "aspetta" l'hash del prossimo commit che la attraversa. Per ogni riga:
//  1. il commit va nella prima corsia che lo aspetta (o in una libera, se è la punta di un ramo);
//  2. le altre corsie che lo aspettavano convergono su di lui e si liberano;
//  3. il primo genitore eredita la corsia del commit, gli altri ne prendono una libera
//     (o si agganciano a quella in cui il genitore è già atteso).
// Ogni collegamento tra una riga e la successiva diventa un segmento (retto o curvo).

export type GraphInput = {
  readonly hash: string;
  readonly parents: readonly string[];
};

export type GraphGrid = {
  readonly x: number;
  readonly y: number;
  readonly offsetX: number;
  readonly offsetY: number;
};

export const DEFAULT_GRID: GraphGrid = { x: 16, y: 24, offsetX: 12, offsetY: 12 };
export const GRAPH_COLOURS: readonly string[] = [
  '#4e9af1',
  '#e5604d',
  '#5cc16a',
  '#e0a030',
  '#9b6bd6',
  '#2bb5a8',
  '#d65aa0',
  '#8aa63a',
  '#d9794a',
  '#6f86d6',
  '#c9b038',
  '#5aa0b8',
];
export const UNCOMMITTED_COLOUR = '#808080';

export type GraphPath = {
  readonly d: string;
  readonly colour: number;
  readonly committed: boolean;
};

export type GraphNode = {
  readonly row: number;
  readonly cx: number;
  readonly cy: number;
  readonly colour: number;
  readonly committed: boolean;
  readonly current: boolean;
};

export type GraphLayout = {
  readonly paths: readonly GraphPath[];
  readonly nodes: readonly GraphNode[];
  readonly width: number;
  readonly height: number;
};

/** Collegamento in arrivo su una corsia, partito da `from` (indice di corsia) nella riga precedente. */
type Incoming = {
  readonly from: number;
  readonly committed: boolean;
};

type Lane = {
  /** Hash del commit che questa corsia aspetta. */
  readonly hash: string;
  readonly colour: number;
  /** Collegamento principale + eventuali altri agganciati (genitore già atteso in questa corsia). */
  readonly incoming: readonly Incoming[];
};

type Lanes = readonly (Lane | undefined)[];

type Segment = {
  readonly x1: number;
  readonly x2: number;
  /** Riga di partenza; l'arrivo è sempre la riga successiva. */
  readonly row: number;
  readonly colour: number;
  readonly committed: boolean;
};

type Row = {
  readonly segments: readonly Segment[];
  readonly node: GraphNode;
};

type Scan = {
  readonly lanes: Lanes;
  readonly maxLane: number;
  readonly rows: readonly Row[];
};

type Run = {
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly colour: number;
  readonly committed: boolean;
};

type Trace = {
  readonly runs: ReadonlyMap<string, Run>;
  readonly paths: readonly GraphPath[];
};

const setAt = <T>(list: readonly T[], i: number, value: T): readonly T[] => [
  ...list.slice(0, i),
  value,
  ...list.slice(i + 1),
];

const freeColour = (lanes: Lanes): number => {
  const used = new Set(lanes.flatMap((l) => (l ? [l.colour] : [])));
  return Array.from({ length: used.size + 1 }, (_, i) => i).find((c) => !used.has(c)) ?? used.size;
};

const freeLane = (lanes: Lanes): number => {
  const i = lanes.indexOf(undefined);
  return i >= 0 ? i : lanes.length;
};

/** Segmenti dalla riga `row - 1` alla riga `row`; `target` = hash del commit della riga (null = oltre la fine). */
const flushIncoming = (
  lanes: Lanes,
  row: number,
  target: string | undefined,
  nodeLane: number,
): { readonly lanes: Lanes; readonly segments: readonly Segment[] } => {
  const to = (lane: Lane, x: number): number => (lane.hash === target ? nodeLane : x);
  return {
    segments: lanes.flatMap((lane, x) =>
      lane
        ? lane.incoming.map((inc) => ({
            x1: inc.from,
            x2: to(lane, x),
            row: row - 1,
            colour: lane.colour,
            committed: inc.committed,
          }))
        : [],
    ),
    // la corsia che converge sul commit si libera
    lanes: lanes.map((lane, x) =>
      lane && to(lane, x) === x ? { ...lane, incoming: [{ from: x, committed: true }] } : undefined,
    ),
  };
};

const scanRow = (
  { lanes, maxLane, rows }: Scan,
  c: GraphInput & { readonly uncommitted?: boolean },
  row: number,
  headHash: string | undefined,
  grid: GraphGrid,
): Scan => {
  // 1. corsia del commit
  const found = lanes.findIndex((l) => l?.hash === c.hash);
  const lane = found < 0 ? freeLane(lanes) : found;
  // 2. segmenti in arrivo (le corsie che aspettavano questo commit convergono qui)
  const waiting = found < 0 ? undefined : lanes[lane];
  const colour = waiting ? waiting.colour : freeColour(lanes);
  const flushed = flushIncoming(lanes, row, c.hash, lane);
  const committed = c.uncommitted !== true;
  const node = {
    row,
    cx: lane * grid.x + grid.offsetX,
    cy: row * grid.y + grid.offsetY,
    colour,
    committed,
    current: c.uncommitted === true || c.hash === headHash,
  };
  // 3. genitori
  const after = c.parents.reduce<{ readonly lanes: Lanes; readonly maxLane: number }>(
    (acc, p, i) => {
      const at = acc.lanes.findIndex((l) => l?.hash === p);
      const existing = at < 0 ? undefined : acc.lanes[at];
      if (existing)
        return {
          lanes: setAt(acc.lanes, at, { ...existing, incoming: [...existing.incoming, { from: lane, committed }] }),
          maxLane: acc.maxLane,
        };
      const target = i === 0 ? lane : freeLane(acc.lanes);
      const next = { hash: p, colour: i === 0 ? colour : freeColour(acc.lanes), incoming: [{ from: lane, committed }] };
      return { lanes: setAt(acc.lanes, target, next), maxLane: Math.max(acc.maxLane, target) };
    },
    { lanes: setAt(flushed.lanes, lane, undefined), maxLane: Math.max(maxLane, lane) },
  );
  return { ...after, rows: [...rows, { segments: flushed.segments, node }] };
};

/**
 * Calcola corsie, percorsi e nodi. `commits` in ordine topologico; un elemento con `uncommitted`
 * (la riga "modifiche non committate", in testa) viene disegnato tratteggiato e in grigio.
 */
export const layoutGraph = (
  commits: readonly (GraphInput & { readonly uncommitted?: boolean })[],
  headHash: string | undefined,
  grid: GraphGrid = DEFAULT_GRID,
): GraphLayout => {
  const scan = commits.reduce<Scan>((acc, c, row) => scanRow(acc, c, row, headHash, grid), {
    lanes: [],
    maxLane: 0,
    rows: [],
  });
  // Le corsie ancora aperte proseguono fino al bordo inferiore (storia oltre la pagina caricata).
  const segments = [
    ...scan.rows.flatMap((r) => r.segments),
    ...flushIncoming(scan.lanes, commits.length, undefined, 0).segments,
  ];

  // Segmenti dritti consecutivi sulla stessa corsia e colore: un solo tratto.
  const px = (x: number): number => x * grid.x + grid.offsetX;
  const py = (row: number): number => row * grid.y + grid.offsetY;
  const runPath = (r: Run): GraphPath => ({
    d: `M${px(r.x)},${py(r.y1)}L${px(r.x)},${py(r.y2)}`,
    colour: r.colour,
    committed: r.committed,
  });
  const bend = grid.y * 0.6;
  const trace = [...segments]
    .sort((a, b) => a.row - b.row)
    .reduce<Trace>(
      ({ runs, paths }, s) => {
        if (s.x1 !== s.x2) {
          const [xa, ya, xb, yb] = [px(s.x1), py(s.row), px(s.x2), py(s.row + 1)];
          const d = `M${xa},${ya}C${xa},${ya + bend} ${xb},${yb - bend} ${xb},${yb}`;
          return { runs, paths: [...paths, { d, colour: s.colour, committed: s.committed }] };
        }
        const key = `${s.x1}|${s.colour}|${s.committed}`;
        const run = runs.get(key);
        if (run && run.y2 === s.row)
          return { runs: new Map([...runs].map(([k, r]) => [k, k === key ? { ...r, y2: s.row + 1 } : r])), paths };
        const started = { x: s.x1, y1: s.row, y2: s.row + 1, colour: s.colour, committed: s.committed };
        return {
          runs: new Map([...[...runs].filter(([k]) => k !== key), [key, started] as const]),
          paths: run ? [...paths, runPath(run)] : paths,
        };
      },
      { runs: new Map(), paths: [] },
    );

  return {
    paths: [...trace.paths, ...[...trace.runs.values()].map(runPath)],
    nodes: scan.rows.map((r) => r.node),
    width: 2 * grid.offsetX + scan.maxLane * grid.x,
    height: commits.length * grid.y,
  };
};

export const UNCOMMITTED = 'UNCOMMITTED';

export const CURRENT_BRANCH = 'HEAD';

export const graphRows = (
  commits: readonly GraphInput[],
  head: string | undefined,
  { branch, dirty }: { readonly branch: string; readonly dirty: boolean },
): {
  readonly rows: readonly (GraphInput & { readonly uncommitted?: boolean })[];
  readonly uncommitted: boolean;
  readonly key: string;
} => {
  const parent = dirty && (!branch || branch === CURRENT_BRANCH) ? head : undefined;
  const uncommitted = parent !== undefined;
  const rows = commits.map((c) => ({ hash: c.hash, parents: c.parents }));
  return {
    rows: parent === undefined ? rows : [{ hash: UNCOMMITTED, parents: [parent], uncommitted: true }, ...rows],
    uncommitted,
    key: `${commits.map((c) => c.hash).join(',')}|${head}|${uncommitted}`,
  };
};

export const splitMessage = (body: string): { readonly subject: string; readonly rest: string } => {
  const [subject = '', ...rest] = body.split('\n');
  return { subject, rest: rest.join('\n').trim() };
};
