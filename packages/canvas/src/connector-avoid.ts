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
// @experimental — may change in any minor release.

import type { Point, Rect } from "./surface";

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

const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;

function headingIndex(heading: Heading): number {
  switch (heading) {
    case "e":
      return 0;
    case "s":
      return 1;
    case "w":
      return 2;
    case "n":
      return 3;
  }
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
function sortDistinctLines(values: number[]): number[] {
  values.sort((a, b) => a - b);
  let write = 0;
  let prev = Number.NaN;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i]!;
    if (v !== prev) {
      values[write++] = v;
      prev = v;
    }
  }
  values.length = write;
  return values;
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
    const fArr = this.f;
    const seqArr = this.seq;
    const stateArr = this.state;
    const tf = fArr[i]!;
    fArr[i] = fArr[j]!;
    fArr[j] = tf;
    const ts = seqArr[i]!;
    seqArr[i] = seqArr[j]!;
    seqArr[j] = ts;
    const tst = stateArr[i]!;
    stateArr[i] = stateArr[j]!;
    stateArr[j] = tst;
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
    const stateArr = this.state;
    const top = stateArr[0]!;
    const last = stateArr.length - 1;
    if (last > 0) {
      this.f[0] = this.f[last]!;
      this.seq[0] = this.seq[last]!;
      stateArr[0] = stateArr[last]!;
    }
    this.f.pop();
    this.seq.pop();
    stateArr.pop();
    const len = stateArr.length;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      if (left >= len) break;
      const right = left + 1;
      let smallest = this.less(left, index) ? left : index;
      if (right < len && this.less(right, smallest)) smallest = right;
      if (smallest === index) break;
      this.swap(index, smallest);
      index = smallest;
    }
    return top;
  }
}

/** Whether a port's stub is usable: its own segment and its stub point clear every box but its own. */
function usablePort(port: RoutePort, blocked: readonly Rect[], area: Rect): boolean {
  const sx = port.stub.x;
  const sy = port.stub.y;
  if (!(sx > area.x - 1 && sx < area.x + area.width + 1 && sy > area.y - 1 && sy < area.y + area.height + 1)) {
    return false;
  }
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
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i]!;
    const len = out.length;
    const last = len > 0 ? out[len - 1] : undefined;
    if (last !== undefined && last.x === point.x && last.y === point.y) continue;
    const before = len > 1 ? out[len - 2] : undefined;
    if (
      before !== undefined &&
      last !== undefined &&
      ((before.x === last.x && last.x === point.x) || (before.y === last.y && last.y === point.y))
    ) {
      out[len - 1] = point;
      continue;
    }
    out.push(point);
  }
  return out;
}

function indexOfSorted(sorted: readonly number[], value: number): number | undefined {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = sorted[mid]!;
    if (v === value) return mid;
    if (v < value) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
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
  const starts: RoutePort[] = [];
  for (let i = 0; i < input.starts.length; i += 1) {
    const port = input.starts[i]!;
    if (usablePort(port, blocked, area)) starts.push(port);
  }
  if (starts.length === 0) return undefined;
  const ends: RoutePort[] = [];
  for (let i = 0; i < input.ends.length; i += 1) {
    const port = input.ends[i]!;
    if (usablePort(port, blocked, area)) ends.push(port);
  }
  if (ends.length === 0) return undefined;

  const left = area.x;
  const top = area.y;
  const right = left + area.width;
  const bottom = top + area.height;
  const rawNb = blocked.length;
  const bLeft = new Float64Array(rawNb);
  const bTop = new Float64Array(rawNb);
  const bRight = new Float64Array(rawNb);
  const bBottom = new Float64Array(rawNb);
  let nb = 0;

  const rawX: number[] = [];
  const rawY: number[] = [];
  if (Number.isFinite(left)) rawX.push(left);
  if (Number.isFinite(right) && right >= left) rawX.push(right);
  if (Number.isFinite(top)) rawY.push(top);
  if (Number.isFinite(bottom) && bottom >= top) rawY.push(bottom);

  for (let k = 0; k < rawNb; k += 1) {
    const box = blocked[k]!;
    const bx0 = box.x;
    const by0 = box.y;
    const bx1 = bx0 + box.width;
    const by1 = by0 + box.height;
    if (Number.isFinite(bx0) && bx0 >= left && bx0 <= right) rawX.push(bx0);
    if (Number.isFinite(bx1) && bx1 >= left && bx1 <= right) rawX.push(bx1);
    if (Number.isFinite(by0) && by0 >= top && by0 <= bottom) rawY.push(by0);
    if (Number.isFinite(by1) && by1 >= top && by1 <= bottom) rawY.push(by1);
    if (bx1 > left && bx0 < right && by1 > top && by0 < bottom) {
      bLeft[nb] = bx0;
      bTop[nb] = by0;
      bRight[nb] = bx1;
      bBottom[nb] = by1;
      nb += 1;
    }
  }
  for (let k = 0; k < starts.length; k += 1) {
    const sx = starts[k]!.stub.x;
    const sy = starts[k]!.stub.y;
    if (Number.isFinite(sx) && sx >= left && sx <= right) rawX.push(sx);
    if (Number.isFinite(sy) && sy >= top && sy <= bottom) rawY.push(sy);
  }
  for (let k = 0; k < ends.length; k += 1) {
    const ex = ends[k]!.stub.x;
    const ey = ends[k]!.stub.y;
    if (Number.isFinite(ex) && ex >= left && ex <= right) rawX.push(ex);
    if (Number.isFinite(ey) && ey >= top && ey <= bottom) rawY.push(ey);
  }

  const xs = sortDistinctLines(rawX);
  const ys = sortDistinctLines(rawY);
  const nx = xs.length;
  const ny = ys.length;
  const nodes = nx * ny;

  // Node and edge blocking, decided lazily and remembered: 0 unknown, 1 open, 2 blocked.
  const nodeState = new Uint8Array(nodes);
  const nodeOpen = (node: number, px: number, py: number): boolean => {
    let state = nodeState[node]!;
    if (state === 0) {
      state = 1;
      for (let k = 0; k < nb; k += 1) {
        if (px > bLeft[k]! && px < bRight[k]! && py > bTop[k]! && py < bBottom[k]!) {
          state = 2;
          break;
        }
      }
      nodeState[node] = state;
    }
    return state === 1;
  };

  // Edges east of a node and south of a node.
  const eastState = new Uint8Array(nodes);
  const southState = new Uint8Array(nodes);
  const edgeOpen = (a: number, b: number, heading: number, ax: number, ay: number, bx: number, by: number): boolean => {
    const horizontal = heading === 0 || heading === 2;
    const owner = heading === 0 || heading === 1 ? a : b;
    const table = horizontal ? eastState : southState;
    let state = table[owner]!;
    if (state === 0) {
      state = 1;
      if (horizontal) {
        const minX = ax < bx ? ax : bx;
        const maxX = ax < bx ? bx : ax;
        for (let k = 0; k < nb; k += 1) {
          if (ay > bTop[k]! && ay < bBottom[k]!) {
            const lo = minX > bLeft[k]! ? minX : bLeft[k]!;
            const hi = maxX < bRight[k]! ? maxX : bRight[k]!;
            if (lo < hi) {
              state = 2;
              break;
            }
          }
        }
      } else {
        const minY = ay < by ? ay : by;
        const maxY = ay < by ? by : ay;
        for (let k = 0; k < nb; k += 1) {
          if (ax > bLeft[k]! && ax < bRight[k]!) {
            const lo = minY > bTop[k]! ? minY : bTop[k]!;
            const hi = maxY < bBottom[k]! ? maxY : bBottom[k]!;
            if (lo < hi) {
              state = 2;
              break;
            }
          }
        }
      }
      table[owner] = state;
    }
    return state === 1;
  };

  // Goals: an end port's stub, entered toward its box along the opposite of its heading.
  const goalNodes: { node: number; port: RoutePort; inward: number; tail: number }[] = [];
  for (let k = 0; k < ends.length; k += 1) {
    const port = ends[k]!;
    const gi = indexOfSorted(xs, port.stub.x);
    const gj = indexOfSorted(ys, port.stub.y);
    if (gi === undefined || gj === undefined) continue;
    const node = gj * nx + gi;
    if (!nodeOpen(node, xs[gi]!, ys[gj]!)) continue;
    goalNodes.push({
      node,
      port,
      inward: (headingIndex(port.heading) + 2) & 3,
      tail: Math.abs(port.stub.x - port.point.x) + Math.abs(port.stub.y - port.point.y),
    });
  }
  const goalCount = goalNodes.length;
  if (goalCount === 0) return undefined;

  const goalX = new Float64Array(goalCount);
  const goalY = new Float64Array(goalCount);
  const goalTail = new Float64Array(goalCount);
  const goalInward = new Uint8Array(goalCount);
  const goalsAt = new Map<number, number[]>();
  for (let k = 0; k < goalCount; k += 1) {
    const goal = goalNodes[k]!;
    goalX[k] = goal.port.stub.x;
    goalY[k] = goal.port.stub.y;
    goalTail[k] = goal.tail;
    goalInward[k] = goal.inward;
    let list = goalsAt.get(goal.node);
    if (list === undefined) {
      list = [];
      goalsAt.set(goal.node, list);
    }
    list.push(k);
  }

  const heuristic = (px: number, py: number): number => {
    let best = Number.POSITIVE_INFINITY;
    for (let k = 0; k < goalCount; k += 1) {
      const dist = Math.abs(goalX[k]! - px) + Math.abs(goalY[k]! - py) + goalTail[k]!;
      if (dist < best) best = dist;
    }
    return best;
  };

  // States are node * 4 + heading; terminal states follow, one per goal.
  const states = nodes * 4;
  const cost = new Float64Array(states + goalCount).fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(states + goalCount).fill(-1);
  const startOf = new Map<number, RoutePort>();
  const heap = new Heap();
  for (let k = 0; k < starts.length; k += 1) {
    const port = starts[k]!;
    const si = indexOfSorted(xs, port.stub.x);
    const sj = indexOfSorted(ys, port.stub.y);
    if (si === undefined || sj === undefined) continue;
    const node = sj * nx + si;
    const px = xs[si]!;
    const py = ys[sj]!;
    if (!nodeOpen(node, px, py)) continue;
    const state = node * 4 + headingIndex(port.heading);
    const g = Math.abs(port.stub.x - port.point.x) + Math.abs(port.stub.y - port.point.y);
    if (g >= cost[state]!) continue;
    cost[state] = g;
    startOf.set(state, port);
    heap.push(g + heuristic(px, py), state);
  }

  const done = new Uint8Array(states + goalCount);
  let expansions = 0;
  while (heap.size > 0) {
    const state = heap.pop();
    if (done[state] === 1) continue;
    done[state] = 1;
    if (state >= states) return trace(state);
    expansions += 1;
    if (expansions > maxExpansions) return undefined;
    const heading = state & 3;
    const node = (state - heading) / 4;
    const g = cost[state]!;
    const atNode = goalsAt.get(node);
    if (atNode !== undefined) {
      for (let k = 0; k < atNode.length; k += 1) {
        const goalIndex = atNode[k]!;
        const terminal = states + goalIndex;
        const total = g + goalTail[goalIndex]! + (heading === goalInward[goalIndex]! ? 0 : bendCost);
        if (total < cost[terminal]!) {
          cost[terminal] = total;
          parent[terminal] = state;
          heap.push(total, terminal);
        }
      }
    }
    const i = node % nx;
    const j = (node - i) / nx;
    const px = xs[i]!;
    const py = ys[j]!;
    const opposite = heading ^ 2;
    for (let next = 0; next < 4; next += 1) {
      // A route never doubles back on itself.
      if (next === opposite) continue;
      const ni = i + DX[next]!;
      const nj = j + DY[next]!;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const neighbour = nj * nx + ni;
      const nxCoord = xs[ni]!;
      const nyCoord = ys[nj]!;
      if (!nodeOpen(neighbour, nxCoord, nyCoord) || !edgeOpen(node, neighbour, next, px, py, nxCoord, nyCoord)) continue;
      const step = Math.abs(nxCoord - px) + Math.abs(nyCoord - py);
      const nextState = neighbour * 4 + next;
      const nextCost = g + step + (next === heading ? 0 : bendCost);
      if (nextCost < cost[nextState]!) {
        cost[nextState] = nextCost;
        parent[nextState] = state;
        heap.push(nextCost + heuristic(nxCoord, nyCoord), nextState);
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
      const n = Math.floor(state / 4);
      const ni = n % nx;
      points.push({ x: xs[ni]!, y: ys[(n - ni) / nx]! });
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
