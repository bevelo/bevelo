// The path of an elbow between two boxes, given the side each end leaves its box through (connector.ts).
//
// The path takes the fewest bends that leave both ends straight out and pass through neither box, and
// the shortest of those. Its turns sit on a few lines: the middle of the gap between the boxes, a
// clearance out from each end's side, and a clearance outside both boxes.
//
// @experimental — may change in any minor release.

import { polylineCrosses } from "./connector-avoid";
import type { Heading } from "./connector-avoid";
import type { Point, Rect } from "./surface";

/**
 * How far an elbow runs clear of its boxes before it turns, in world units: room for the arrowhead of a
 * line up to 4 wide. A gap too narrow for two is halved.
 */
export const ELBOW_CLEARANCE = 24;

/** One end of an elbow: its box, the point on it, and the side the line leaves through. */
export interface ElbowEnd {
  readonly box: Rect;
  readonly point: Point;
  readonly heading: Heading;
}

/** An elbow's points, and the axis its bend moves a segment along. */
export interface ElbowPath {
  readonly points: readonly Point[];
  readonly bendAxis: "x" | "y";
}

/** The four edges of a box, named by the side an end leaves through. */
type Edges = Record<Heading, number>;

/** A path before its bend, and the same path with one segment moved along `bendAxis`. */
interface Candidate {
  readonly points: readonly Point[];
  readonly bendAxis: "x" | "y";
  readonly bent: (by: number) => readonly Point[];
}

const FLIPPED: Record<Heading, Heading> = { e: "s", s: "e", w: "n", n: "w" };

function flipPoint(point: Point): Point {
  return { x: point.y, y: point.x };
}

function flipEnd(end: ElbowEnd): ElbowEnd {
  const { x, y, width, height } = end.box;
  return { box: { x: y, y: x, width: height, height: width }, point: flipPoint(end.point), heading: FLIPPED[end.heading] };
}

function edgesOf(box: Rect): Edges {
  return { w: box.x, n: box.y, e: box.x + box.width, s: box.y + box.height };
}

/** The space between two boxes on one axis: how wide it is (negative when they share a span) and its middle. */
function gapBetween(a: Edges, b: Edges, low: "w" | "n", high: "e" | "s"): { readonly width: number; readonly middle: number } {
  const [first, second] = a[high] <= b[low] ? [a, b] : [b, a];
  return { width: second[low] - first[high], middle: (first[high] + second[low]) / 2 };
}

/**
 * The lines an elbow may turn on. `from` and `to` are the boxes' edges moved out by the clearance; in a
 * gap too narrow for both, facing edges stop at its middle, so there is always room to turn.
 */
function turningLines(fromBox: Rect, toBox: Rect) {
  const a = edgesOf(fromBox);
  const b = edgesOf(toBox);
  const across = gapBetween(a, b, "w", "e");
  const down = gapBetween(a, b, "n", "s");
  const outside = (edges: Edges): Edges => ({
    w: edges.w - ELBOW_CLEARANCE,
    n: edges.n - ELBOW_CLEARANCE,
    e: edges.e + ELBOW_CLEARANCE,
    s: edges.s + ELBOW_CLEARANCE,
  });
  const from = outside(a);
  const to = outside(b);
  const share = (gap: typeof across, other: typeof across, low: "w" | "n", high: "e" | "s") => {
    if (gap.width < 0 || gap.width >= ELBOW_CLEARANCE * 2) return;
    // Boxes level at an edge but apart on the other axis have room to step out past each other.
    if (gap.width === 0 && other.width > 0) return;
    const [first, second] = a[high] <= b[low] ? [from, to] : [to, from];
    first[high] = gap.middle;
    second[low] = gap.middle;
  };
  share(across, down, "w", "e");
  share(down, across, "n", "s");
  // The gap's middle comes first: of equally short paths the first wins.
  const xs = [...(across.width >= 0 ? [across.middle] : []), from.w, from.e, to.w, to.e];
  const ys = [...(down.width >= 0 ? [down.middle] : []), from.n, from.s, to.n, to.s];
  return { from, to, xs, ys };
}

type TurningLines = ReturnType<typeof turningLines>;

/** Whether a coordinate is at least as far out as a side's own turning line. */
function clears(value: number, side: Heading, edges: Edges): boolean {
  return side === "e" || side === "s" ? value >= edges[side] : value <= edges[side];
}

function lengthOf(points: readonly Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.abs(points[index]!.x - points[index - 1]!.x) + Math.abs(points[index]!.y - points[index - 1]!.y);
  }
  return total;
}

/** The first of the shortest candidates that pass through neither box. */
function shortest(candidates: readonly Candidate[], clear: (points: readonly Point[]) => boolean): Candidate | undefined {
  let best: Candidate | undefined;
  let bestLength = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const length = lengthOf(candidate.points);
    // Rounding must not let an equally long path displace the one through the middle of the gap.
    if (!(length < bestLength * (1 - 1e-9)) || !clear(candidate.points)) continue;
    best = candidate;
    bestLength = length;
  }
  return best;
}

/** A path from its points as a function of the moved segment's coordinate, `at` before any bend. */
function candidate(bendAxis: "x" | "y", at: number, through: (at: number) => readonly Point[]): Candidate {
  return { points: through(at), bendAxis, bent: (by) => through(at + by) };
}

/** Paths from a side facing along x to a side facing along x: Z and U shapes, then ones around a box. */
function parallelPaths(from: ElbowEnd, to: ElbowEnd, lines: TurningLines): readonly (() => readonly Candidate[])[] {
  const start = from.point;
  const end = to.point;
  const starts = lines.xs.filter((x) => clears(x, from.heading, lines.from));
  const ends = lines.xs.filter((x) => clears(x, to.heading, lines.to));
  const direct = () => starts
    .filter((x) => clears(x, to.heading, lines.to))
    .map((x) => candidate("x", x, (at) => [start, { x: at, y: start.y }, { x: at, y: end.y }, end]));
  const around = () => lines.ys.flatMap((y) =>
    starts.flatMap((x1) =>
      ends.map((x2) =>
        candidate("y", y, (at) => [start, { x: x1, y: start.y }, { x: x1, y: at }, { x: x2, y: at }, { x: x2, y: end.y }, end]),
      ),
    ),
  );
  return [direct, around];
}

/** Paths from a side facing along x to a side facing along y: the L, then ones around a box. */
function cornerPaths(from: ElbowEnd, to: ElbowEnd, lines: TurningLines): readonly (() => readonly Candidate[])[] {
  const start = from.point;
  const end = to.point;
  const single: Candidate[] = [];
  if (clears(end.x, from.heading, lines.from) && clears(start.y, to.heading, lines.to)) {
    // A bend steps the half of the longer leg beside the corner off its line.
    const points = [start, { x: end.x, y: start.y }, end];
    const halfway = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const stepped: Omit<Candidate, "points"> =
      Math.abs(end.x - start.x) >= Math.abs(end.y - start.y)
        ? {
            bendAxis: "y",
            bent: (by) => [start, { x: halfway.x, y: start.y }, { x: halfway.x, y: start.y + by }, { x: end.x, y: start.y + by }, end],
          }
        : {
            bendAxis: "x",
            bent: (by) => [start, { x: end.x + by, y: start.y }, { x: end.x + by, y: halfway.y }, { x: end.x, y: halfway.y }, end],
          };
    single.push({ points, ...stepped, bent: (by) => (by === 0 ? points : stepped.bent(by)) });
  }
  const around = () => lines.xs
    .filter((x) => clears(x, from.heading, lines.from))
    .flatMap((x) =>
      lines.ys
        .filter((y) => clears(y, to.heading, lines.to))
        .map((y) => {
          const through = (atX: number, atY: number) => [start, { x: atX, y: start.y }, { x: atX, y: atY }, { x: end.x, y: atY }, end];
          return Math.abs(end.x - x) >= Math.abs(y - start.y)
            ? candidate("y", y, (at) => through(x, at))
            : candidate("x", x, (at) => through(at, y));
        }),
    );
  return [() => single, around];
}

/**
 * The elbow between two ends of boxes that share no area. `bend` moves one segment across itself, by its
 * part along the path's `bendAxis`. `undefined` when no path exists, which takes non-finite input.
 */
export function elbowPath(from: ElbowEnd, to: ElbowEnd, bend: Point): ElbowPath | undefined {
  if (from.heading === "n" || from.heading === "s") {
    const flipped = elbowPath(flipEnd(from), flipEnd(to), flipPoint(bend));
    if (flipped === undefined) return undefined;
    return { points: flipped.points.map(flipPoint), bendAxis: flipped.bendAxis === "x" ? "y" : "x" };
  }
  const lines = turningLines(from.box, to.box);
  const parallel = to.heading === "e" || to.heading === "w";
  const enter = parallel ? { x: lines.to[to.heading], y: to.point.y } : { x: to.point.x, y: lines.to[to.heading] };
  const leave = { x: lines.from[from.heading], y: from.point.y };
  // An end inside its box crosses it on the way out, so the check starts where the line is clear of it.
  const clear = (points: readonly Point[]) => {
    const outside = [leave, ...points.slice(1, -1), enter];
    return !polylineCrosses(outside, from.box) && !polylineCrosses(outside, to.box);
  };
  // Shapes come with the fewest bends first, so a later one is built only when no earlier one fits.
  for (const shape of parallel ? parallelPaths(from, to, lines) : cornerPaths(from, to, lines)) {
    const best = shortest(shape(), clear);
    if (best !== undefined) return { points: best.bent(bend[best.bendAxis]), bendAxis: best.bendAxis };
  }
  return undefined;
}
