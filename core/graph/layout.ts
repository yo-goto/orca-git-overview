// Layout of the commit graph. Original code.
//
// Algorithm: the commits are scanned in topological order (children before parents), keeping a list
// of lanes; each lane "waits for" the hash of the next commit that crosses it. For each row:
//  1. the commit goes into the first lane that waits for it (or a free one, if it is a branch tip);
//  2. the other lanes that were waiting for it converge on it and become free;
//  3. the first parent inherits the commit's lane, the others take a free one
//     (or attach to the one where the parent is already expected).
// Each link between a row and the next becomes a segment (straight or curved).

export type GraphInput = {
  readonly hash: string;
  readonly parents: readonly string[];
};

export type GraphRow = GraphInput & { readonly uncommitted?: boolean };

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

/** Link arriving on a lane, starting from `from` (lane index) in the previous row. */
type Incoming = {
  readonly from: number;
  readonly committed: boolean;
};

type Lane = {
  /** Hash of the commit this lane waits for. */
  readonly hash: string;
  readonly colour: number;
  /** Main link + any others attached (parent already expected in this lane). */
  readonly incoming: readonly Incoming[];
};

type Lanes = readonly (Lane | undefined)[];

type Segment = {
  readonly x1: number;
  readonly x2: number;
  /** Starting row; the end is always the next row. */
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

type RowNode = { readonly hash: string | undefined; readonly lane: number };

/** Segments from row `row - 1` to row `row`; `node.hash` = hash of the commit of the row (undefined = past the end). */
const flushIncoming = (
  lanes: Lanes,
  row: number,
  { hash: target, lane: nodeLane }: RowNode,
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
    // the lane that converges on the commit becomes free
    lanes: lanes.map((lane, x) =>
      lane && to(lane, x) === x ? { ...lane, incoming: [{ from: x, committed: true }] } : undefined,
    ),
  };
};

type ScanContext = { readonly headHash: string | undefined; readonly grid: GraphGrid };

const scanRow =
  ({ headHash, grid }: ScanContext) =>
  ({ lanes, maxLane, rows }: Scan, c: GraphRow, row: number): Scan => {
    // 1. lane of the commit
    const found = lanes.findIndex((l) => l?.hash === c.hash);
    const lane = found < 0 ? freeLane(lanes) : found;
    // 2. incoming segments (the lanes that were waiting for this commit converge here)
    const waiting = found < 0 ? undefined : lanes[lane];
    const colour = waiting ? waiting.colour : freeColour(lanes);
    const flushed = flushIncoming(lanes, row, { hash: c.hash, lane });
    const committed = c.uncommitted !== true;
    const node = {
      row,
      cx: lane * grid.x + grid.offsetX,
      cy: row * grid.y + grid.offsetY,
      colour,
      committed,
      current: c.uncommitted === true || c.hash === headHash,
    };
    // 3. parents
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
        const next = {
          hash: p,
          colour: i === 0 ? colour : freeColour(acc.lanes),
          incoming: [{ from: lane, committed }],
        };
        return { lanes: setAt(acc.lanes, target, next), maxLane: Math.max(acc.maxLane, target) };
      },
      { lanes: setAt(flushed.lanes, lane, undefined), maxLane: Math.max(maxLane, lane) },
    );
    return { ...after, rows: [...rows, { segments: flushed.segments, node }] };
  };

/**
 * Computes lanes, paths and nodes. `commits` in topological order; an element with `uncommitted`
 * (the "uncommitted changes" row, at the top) is drawn dashed and in gray.
 */
export const layoutGraph = (
  commits: readonly GraphRow[],
  headHash: string | undefined,
  grid: GraphGrid = DEFAULT_GRID,
): GraphLayout => {
  const scan = commits.reduce<Scan>(scanRow({ headHash, grid }), {
    lanes: [],
    maxLane: 0,
    rows: [],
  });
  // Lanes still open continue to the bottom edge (history beyond the loaded page).
  const segments = [
    ...scan.rows.flatMap((r) => r.segments),
    ...flushIncoming(scan.lanes, commits.length, { hash: undefined, lane: 0 }).segments,
  ];

  // Consecutive straight segments on the same lane and color: a single stroke.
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

type BranchState = { readonly branch: string; readonly dirty: boolean };

export const graphRows = (
  commits: readonly GraphInput[],
  head: string | undefined,
  { branch, dirty }: BranchState,
): {
  readonly rows: readonly GraphRow[];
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
