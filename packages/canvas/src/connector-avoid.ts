// Orthogonal routing around boxes: the search behind the "elbow-avoid" routing (connector.ts).
//
// The search runs on a sparse grid. Its lines are the edges of the search area, the edges of every
// blocked box, and the stub point of every port; nothing else. Between two neighbouring lines a
// segment is either wholly inside a box's interior or wholly outside it, so a grid path that avoids
// the interiors at its nodes and along its edges avoids them everywhere. A* walks the grid with a
// state per node and heading: a step costs its length, a change of heading costs a fixed bend
// penalty, and the heuristic is the Manhattan distance to the nearest goal, which never
// overestimates. A route therefore has the fewest bends the penalty can buy for its length.
//
// A port is where a route leaves or enters a box: a point on the box, the heading it leaves along,
// and a stub point a clearance away from the box on that heading. The route runs port, stub, grid,
// stub, port. The stub keeps a route from turning flush against its own box.
//
// Everything here is pure and deterministic. The grid is sorted, the heap breaks ties by insertion
// order, and the order of the boxes does not change which nodes and edges are blocked, so two
// replicas with the same input produce the same route. The search stops after a budget of expanded
// states and answers `undefined`; the caller falls back to a simpler route.
//
// @experimental — the router is new; its costs and budgets may change in any minor release.

import type { Point, Rect } from "@bevelo/core";

/** A heading on the grid: east, south, west, north. */
export type Heading = "e" | "s" | "w" | "n";

/** Where a route leaves or enters a box. */
export interface RoutePort {
  /** The point on the box the route starts or ends at. */
  readonly point: Point;
  /** The heading out of the box. An end port is entered along the opposite heading. */
  readonly heading: Heading;
  /** The first grid point: `point` moved out along `heading` past the box and its clearance. */
  readonly stub: Point;
  /** The index in `blocked` of the box this port belongs to: the stub's own segment may cross it. */
  readonly own: number;
}

/** What {@link orthogonalRoute} takes. */
export interface OrthogonalRouteInput {
  /** The route never leaves this box. */
  readonly area: Rect;
  /** Boxes whose interiors the route may not enter. Edges may be touched. */
  readonly blocked: readonly Rect[];
  readonly starts: readonly RoutePort[];
  readonly ends: readonly RoutePort[];
  /** The cost of one change of heading, in world units of length. */
  readonly bendCost: number;
  /** The most states the search pops before it gives up. */
  readonly maxExpansions: number;
}

const HEADINGS: readonly Heading[] = ["e", "s", "w", "n"];
const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;

function headingIndex(heading: Heading): number {
  return HEADINGS.indexOf(heading);
}

/** Whether a point lies strictly inside a box. */
function strictlyInside(point: Point, box: Rect): boolean {
  return point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height;
}

/** Whether an axis-parallel segment passes through a box's interior. Running along an edge does not. */
export function segmentCrosses(a: Point, b: Point, box: Rect): boolean {
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  if (a.y === b.y) {
    if (!(a.y > top && a.y < bottom)) return false;
    return Math.max(Math.min(a.x, b.x), left) < Math.min(Math.max(a.x, b.x), right);
  }
  if (a.x === b.x) {
    if (!(a.x > left && a.x < right)) return false;
    return Math.max(Math.min(a.y, b.y), top) < Math.min(Math.max(a.y, b.y), bottom);
  }
  // Not axis-parallel: tested by its bounding box, which is conservative.
  return (
    Math.max(Math.min(a.x, b.x), left) < Math.min(Math.max(a.x, b.x), right) &&
    Math.max(Math.min(a.y, b.y), top) < Math.min(Math.max(a.y, b.y), bottom)
  );
}

/** Whether any segment of a polyline passes through a box's interior. */
export function polylineCrosses(points: readonly Point[], box: Rect): boolean {
  for (let index = 0; index + 1 < points.length; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    if (a !== undefined && b !== undefined && segmentCrosses(a, b, box)) return true;
  }
  return false;
}

/** The sorted distinct values, held to `[low, high]`. */
function gridLines(values: readonly number[], low: number, high: number): number[] {
  const kept = values.filter((value) => Number.isFinite(value) && value >= low && value <= high);
  kept.sort((a, b) => a - b);
  const lines: number[] = [];
  for (const value of kept) if (lines[lines.length - 1] !== value) lines.push(value);
  return lines;
}

/** A min-heap of states keyed by `f`, ties broken by insertion order. */
class Heap {
  private readonly f: number[] = [];
  private readonly seq: number[] = [];
  private readonly state: number[] = [];
  private counter = 0;

  get size(): number {
    return this.state.length;
  }

  private less(i: number, j: number): boolean {
    const fi = this.f[i]!;
    const fj = this.f[j]!;
    return fi < fj || (fi === fj && this.seq[i]! < this.seq[j]!);
  }

  private swap(i: number, j: number): void {
    [this.f[i], this.f[j]] = [this.f[j]!, this.f[i]!];
    [this.seq[i], this.seq[j]] = [this.seq[j]!, this.seq[i]!];
    [this.state[i], this.state[j]] = [this.state[j]!, this.state[i]!];
  }

  push(f: number, state: number): void {
    this.f.push(f);
    this.seq.push(this.counter++);
    this.state.push(state);
    let index = this.state.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.less(index, parent)) break;
      this.swap(index, parent);
      index = parent;
    }
  }

  pop(): number {
    const top = this.state[0]!;
    const last = this.state.length - 1;
    this.swap(0, last);
    this.f.pop();
    this.seq.pop();
    this.state.pop();
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < this.state.length && this.less(left, smallest)) smallest = left;
      if (right < this.state.length && this.less(right, smallest)) smallest = right;
      if (smallest === index) break;
      this.swap(index, smallest);
      index = smallest;
    }
    return top;
  }
}

/** Whether a port's stub is usable: its own segment and its stub point clear every box but its own. */
function usablePort(port: RoutePort, blocked: readonly Rect[], area: Rect): boolean {
  if (!strictlyInside(port.stub, { x: area.x - 1, y: area.y - 1, width: area.width + 2, height: area.height + 2 })) return false;
  for (let index = 0; index < blocked.length; index += 1) {
    const box = blocked[index]!;
    if (strictlyInside(port.stub, box)) return false;
    if (index !== port.own && segmentCrosses(port.point, port.stub, box)) return false;
  }
  return true;
}

/** Drops interior points that sit on a straight run between their neighbours, and repeats. */
function simplify(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last !== undefined && last.x === point.x && last.y === point.y) continue;
    const before = out[out.length - 2];
    if (
      before !== undefined &&
      last !== undefined &&
      ((before.x === last.x && last.x === point.x) || (before.y === last.y && last.y === point.y))
    ) {
      out[out.length - 1] = point;
      continue;
    }
    out.push(point);
  }
  return out;
}

/**
 * The cheapest orthogonal route from one of `starts` to one of `ends` that enters no blocked interior
 * and stays inside `area`, or `undefined` when there is none or the budget runs out.
 *
 * The route begins at a start port's point and finishes at an end port's point; every segment is
 * axis-parallel, and collinear runs are merged.
 */
export function orthogonalRoute(input: OrthogonalRouteInput): Point[] | undefined {
  const { area, blocked, bendCost, maxExpansions } = input;
  const starts = input.starts.filter((port) => usablePort(port, blocked, area));
  const ends = input.ends.filter((port) => usablePort(port, blocked, area));
  if (starts.length === 0 || ends.length === 0) return undefined;

  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const xs = gridLines(
    [area.x, right, ...blocked.flatMap((box) => [box.x, box.x + box.width]), ...starts.map((p) => p.stub.x), ...ends.map((p) => p.stub.x)],
    area.x,
    right,
  );
  const ys = gridLines(
    [area.y, bottom, ...blocked.flatMap((box) => [box.y, box.y + box.height]), ...starts.map((p) => p.stub.y), ...ends.map((p) => p.stub.y)],
    area.y,
    bottom,
  );
  const nx = xs.length;
  const ny = ys.length;
  const nodes = nx * ny;
  const xIndex = new Map(xs.map((value, index) => [value, index]));
  const yIndex = new Map(ys.map((value, index) => [value, index]));
  const nodeOf = (point: Point): number | undefined => {
    const i = xIndex.get(point.x);
    const j = yIndex.get(point.y);
    return i === undefined || j === undefined ? undefined : j * nx + i;
  };
  const pointOf = (node: number): Point => ({ x: xs[node % nx]!, y: ys[Math.floor(node / nx)]! });

  // Node and edge blocking, decided lazily and remembered: 0 unknown, 1 open, 2 blocked.
  const nodeState = new Uint8Array(nodes);
  const nodeOpen = (node: number): boolean => {
    if (nodeState[node] === 0) {
      const point = pointOf(node);
      nodeState[node] = blocked.some((box) => strictlyInside(point, box)) ? 2 : 1;
    }
    return nodeState[node] === 1;
  };
  // Edges east of a node and south of a node.
  const eastState = new Uint8Array(nodes);
  const southState = new Uint8Array(nodes);
  const edgeOpen = (a: number, b: number, heading: number): boolean => {
    const horizontal = heading === 0 || heading === 2;
    const owner = heading === 0 || heading === 1 ? a : b;
    const table = horizontal ? eastState : southState;
    if (table[owner] === 0) {
      const p = pointOf(a);
      const q = pointOf(b);
      table[owner] = blocked.some((box) => segmentCrosses(p, q, box)) ? 2 : 1;
    }
    return table[owner] === 1;
  };

  // Goals: an end port's stub, entered toward its box along the opposite of its heading.
  const goalNodes: { node: number; port: RoutePort; inward: number; tail: number }[] = [];
  for (const port of ends) {
    const node = nodeOf(port.stub);
    if (node === undefined || !nodeOpen(node)) continue;
    goalNodes.push({
      node,
      port,
      inward: (headingIndex(port.heading) + 2) % 4,
      tail: Math.abs(port.stub.x - port.point.x) + Math.abs(port.stub.y - port.point.y),
    });
  }
  if (goalNodes.length === 0) return undefined;
  const heuristic = (node: number): number => {
    const p = pointOf(node);
    let best = Number.POSITIVE_INFINITY;
    for (const goal of goalNodes) {
      const g = goal.port.stub;
      best = Math.min(best, Math.abs(g.x - p.x) + Math.abs(g.y - p.y) + goal.tail);
    }
    return best;
  };

  // States are node * 4 + heading; terminal states follow, one per goal.
  const states = nodes * 4;
  const cost = new Float64Array(states + goalNodes.length).fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(states + goalNodes.length).fill(-1);
  const startOf = new Map<number, RoutePort>();
  const heap = new Heap();
  for (const port of starts) {
    const node = nodeOf(port.stub);
    if (node === undefined || !nodeOpen(node)) continue;
    const state = node * 4 + headingIndex(port.heading);
    const g = Math.abs(port.stub.x - port.point.x) + Math.abs(port.stub.y - port.point.y);
    if (g >= cost[state]!) continue;
    cost[state] = g;
    startOf.set(state, port);
    heap.push(g + heuristic(node), state);
  }
  const goalsAt = new Map<number, number[]>();
  goalNodes.forEach((goal, index) => {
    const list = goalsAt.get(goal.node) ?? [];
    list.push(index);
    goalsAt.set(goal.node, list);
  });

  const done = new Uint8Array(states + goalNodes.length);
  let expansions = 0;
  while (heap.size > 0) {
    const state = heap.pop();
    if (done[state] === 1) continue;
    done[state] = 1;
    if (state >= states) return trace(state);
    expansions += 1;
    if (expansions > maxExpansions) return undefined;
    const node = Math.floor(state / 4);
    const heading = state % 4;
    const g = cost[state]!;
    for (const goalIndex of goalsAt.get(node) ?? []) {
      const goal = goalNodes[goalIndex]!;
      const terminal = states + goalIndex;
      const total = g + goal.tail + (heading === goal.inward ? 0 : bendCost);
      if (total < cost[terminal]!) {
        cost[terminal] = total;
        parent[terminal] = state;
        heap.push(total, terminal);
      }
    }
    const i = node % nx;
    const j = Math.floor(node / nx);
    for (let next = 0; next < 4; next += 1) {
      // A route never doubles back on itself.
      if (next === (heading + 2) % 4) continue;
      const ni = i + DX[next]!;
      const nj = j + DY[next]!;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const neighbour = nj * nx + ni;
      if (!nodeOpen(neighbour) || !edgeOpen(node, neighbour, next)) continue;
      const step = Math.abs(xs[ni]! - xs[i]!) + Math.abs(ys[nj]! - ys[j]!);
      const nextState = neighbour * 4 + next;
      const nextCost = g + step + (next === heading ? 0 : bendCost);
      if (nextCost < cost[nextState]!) {
        cost[nextState] = nextCost;
        parent[nextState] = state;
        heap.push(nextCost + heuristic(neighbour), nextState);
      }
    }
  }
  return undefined;

  function trace(terminal: number): Point[] {
    const goal = goalNodes[terminal - states]!;
    const points: Point[] = [goal.port.point];
    let state = parent[terminal]!;
    let first = state;
    while (state !== -1) {
      points.push(pointOf(Math.floor(state / 4)));
      first = state;
      state = parent[state]!;
    }
    const start = startOf.get(first)!;
    points.push(start.point);
    points.reverse();
    return simplify(points);
  }
}

/** The stub point a clearance out from a box, on a heading, level with `point`. */
export function stubFor(box: Rect, point: Point, heading: Heading, clearance: number): Point {
  switch (heading) {
    case "e":
      return { x: box.x + box.width + clearance, y: point.y };
    case "w":
      return { x: box.x - clearance, y: point.y };
    case "n":
      return { x: point.x, y: box.y - clearance };
    case "s":
      return { x: point.x, y: box.y + box.height + clearance };
  }
}
