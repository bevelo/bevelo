import type { Point } from "./surface";

/**
 * The edge of an element a connector meets, in world units, when that edge is not its box.
 *
 * A polygon lists its corners in order, closing back to the first; it may be rotated or concave. An
 * ellipse is centred on `cx, cy` with radii `rx, ry`, turned by `angle` radians.
 */
export type ConnectorOutline =
  | { readonly kind: "polygon"; readonly points: readonly Point[] }
  | {
      readonly kind: "ellipse";
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly angle: number;
    };

/** Whether two outlines are the same shape at the same place. */
export function sameOutline(a: ConnectorOutline | undefined, b: ConnectorOutline | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined || a.kind !== b.kind) return false;
  if (a.kind === "ellipse" && b.kind === "ellipse") {
    return a.cx === b.cx && a.cy === b.cy && a.rx === b.rx && a.ry === b.ry && a.angle === b.angle;
  }
  if (a.kind !== "polygon" || b.kind !== "polygon" || a.points.length !== b.points.length) return false;
  return a.points.every((point, index) => point.x === b.points[index]!.x && point.y === b.points[index]!.y);
}

/**
 * The distances along a ray, `origin + t · direction` with `t ≥ 0`, at which it crosses the outline,
 * in increasing order. `direction` need not be a unit vector; `t` is in its units.
 */
function crossings(outline: ConnectorOutline, origin: Point, direction: Point): number[] {
  const hits: number[] = [];
  if (outline.kind === "ellipse") {
    if (!(outline.rx > 0) || !(outline.ry > 0)) return hits;
    // In the ellipse's own frame it is the unit circle: turn, then scale each axis.
    const cos = Math.cos(-outline.angle);
    const sin = Math.sin(-outline.angle);
    const ox = origin.x - outline.cx;
    const oy = origin.y - outline.cy;
    const px = (ox * cos - oy * sin) / outline.rx;
    const py = (ox * sin + oy * cos) / outline.ry;
    const dx = (direction.x * cos - direction.y * sin) / outline.rx;
    const dy = (direction.x * sin + direction.y * cos) / outline.ry;
    const a = dx * dx + dy * dy;
    const b = 2 * (px * dx + py * dy);
    const c = px * px + py * py - 1;
    const disc = b * b - 4 * a * c;
    if (a === 0 || disc < 0) return hits;
    const root = Math.sqrt(disc);
    for (const t of [(-b - root) / (2 * a), (-b + root) / (2 * a)]) if (t >= 0) hits.push(t);
    return hits;
  }
  const { points } = outline;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]!;
    const b = points[(index + 1) % points.length]!;
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const denominator = direction.x * ey - direction.y * ex;
    if (denominator === 0) continue;
    const wx = a.x - origin.x;
    const wy = a.y - origin.y;
    const t = (wx * ey - wy * ex) / denominator;
    const u = (wx * direction.y - wy * direction.x) / denominator;
    if (t >= 0 && u >= 0 && u <= 1) hits.push(t);
  }
  return hits.sort((left, right) => left - right);
}

/**
 * Where a ray from `origin` toward `through` crosses the outline: the first crossing when `last` is
 * false, the last when it is true. From inside a shape the last crossing is where the ray finally leaves
 * it, the point a connector coming from outside meets. `undefined` when the ray misses the outline or
 * `through` is `origin`.
 */
export function outlineCrossing(outline: ConnectorOutline, origin: Point, through: Point, last = false): Point | undefined {
  const direction = { x: through.x - origin.x, y: through.y - origin.y };
  if (direction.x === 0 && direction.y === 0) return undefined;
  const hits = crossings(outline, origin, direction);
  const t = last ? hits.at(-1) : hits[0];
  if (t === undefined || !Number.isFinite(t)) return undefined;
  return { x: origin.x + direction.x * t, y: origin.y + direction.y * t };
}

/** The point of a segment nearest `point`. */
function nearestOnSegment(a: Point, b: Point, point: Point): Point {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const length = ex * ex + ey * ey;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * ex + (point.y - a.y) * ey) / length));
  return { x: a.x + ex * t, y: a.y + ey * t };
}

/** How many segments an ellipse is walked in when looking for its nearest point. */
const ELLIPSE_STEPS = 128;

/** The point of the outline nearest `point`. */
export function nearestOnOutline(outline: ConnectorOutline, point: Point): Point {
  let best: Point | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  const consider = (a: Point, b: Point) => {
    const candidate = nearestOnSegment(a, b, point);
    const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  };
  if (outline.kind === "polygon") {
    const { points } = outline;
    for (let index = 0; index < points.length; index += 1) consider(points[index]!, points[(index + 1) % points.length]!);
  } else {
    const cos = Math.cos(outline.angle);
    const sin = Math.sin(outline.angle);
    const at = (step: number): Point => {
      const theta = (step / ELLIPSE_STEPS) * Math.PI * 2;
      const x = Math.cos(theta) * outline.rx;
      const y = Math.sin(theta) * outline.ry;
      return { x: outline.cx + x * cos - y * sin, y: outline.cy + x * sin + y * cos };
    };
    for (let step = 0; step < ELLIPSE_STEPS; step += 1) consider(at(step), at(step + 1));
  }
  return best ?? point;
}

/** Whether a point lies inside the outline, edges counted as inside. */
export function insideOutline(outline: ConnectorOutline, point: Point): boolean {
  if (outline.kind === "ellipse") {
    if (!(outline.rx > 0) || !(outline.ry > 0)) return false;
    const cos = Math.cos(-outline.angle);
    const sin = Math.sin(-outline.angle);
    const ox = point.x - outline.cx;
    const oy = point.y - outline.cy;
    const x = (ox * cos - oy * sin) / outline.rx;
    const y = (ox * sin + oy * cos) / outline.ry;
    return x * x + y * y <= 1;
  }
  let inside = false;
  const { points } = outline;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const a = points[index]!;
    const b = points[previous]!;
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}
