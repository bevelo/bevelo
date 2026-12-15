import { INK_BRUSHES, outlineNib, type InkBrush, type InkNib, type InkStampLayer } from "./brushes";
import { createStampWalker, type InkStamp } from "./stamps";
import type { InkResponse } from "./responses";
import type { InkMatrix, InkRuler, InkSample, InkStroke, Point, Rect } from "./types";

/**
 * The calls a swept outline is built from. `Path2D` and both 2D contexts satisfy it, so the shape
 * is computed here, in pure code, and the live layer only hands it a path to fill.
 */
export interface InkPathSink {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void;
}

const TAU = Math.PI * 2;

/** The half-axes and rotation of the nib at one sample. */
export interface NibFootprint {
  readonly major: number;
  readonly minor: number;
  readonly rotation: number;
}

/** The nib's footprint at `sample` for a stroke drawn with `nib`. */
export function nibFootprint(nib: InkNib, sample: InkSample, nibAngle: number): NibFootprint {
  const major = sample.width / 2;
  if (nib.kind === "round") return { major, minor: major, rotation: 0 };
  return { major, minor: major * nib.aspect, rotation: nib.angle === "user" ? nibAngle : nib.fixedAngle };
}

/**
 * The point of an oval farthest along direction (nx, ny). For half-axes a, b rotated by θ, with
 * the direction expressed in the oval's own frame as (u, v), that point is (a²u, b²v)/√(a²u² + b²v²)
 * rotated back: the support function of an ellipse.
 */
function support(cx: number, cy: number, foot: NibFootprint, nx: number, ny: number): Point {
  const cos = Math.cos(foot.rotation);
  const sin = Math.sin(foot.rotation);
  const u = nx * cos + ny * sin;
  const v = -nx * sin + ny * cos;
  const a2 = foot.major * foot.major;
  const b2 = foot.minor * foot.minor;
  const length = Math.sqrt(a2 * u * u + b2 * v * v) || 1;
  const lx = (a2 * u) / length;
  const ly = (b2 * v) / length;
  return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
}

function emitNib(sink: InkPathSink, sample: InkSample, foot: NibFootprint): void {
  sink.moveTo(sample.x + foot.major * Math.cos(foot.rotation), sample.y + foot.major * Math.sin(foot.rotation));
  sink.ellipse(sample.x, sample.y, foot.major, Math.max(foot.minor, 1e-3), foot.rotation, 0, TAU, false);
  sink.closePath();
}

function emitQuad(sink: InkPathSink, a: Point, b: Point, c: Point, d: Point): void {
  // Every sub-path goes clockwise, so the non-zero fill is the plain union of all of them. A
  // counter-clockwise quad overlapping a clockwise disc would cancel to zero and punch a hole.
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y) + (c.x - a.x) * (d.y - a.y) - (d.x - a.x) * (c.y - a.y);
  const ring = area >= 0 ? [a, b, c, d] : [a, d, c, b];
  sink.moveTo(ring[0]!.x, ring[0]!.y);
  for (let index = 1; index < 4; index += 1) sink.lineTo(ring[index]!.x, ring[index]!.y);
  sink.closePath();
}

/**
 * Appends the swept outline of samples `from` up to `to` (exclusive) to `sink`: the nib at each
 * sample and the hull joining it to the sample before. Filled non-zero, the pieces union into the
 * stroke, and a range can be appended on its own: painting [0, 40) then [40, 80) covers exactly
 * what painting [0, 80) does, which is how a live stroke paints only what is new.
 */
export function sweepStroke(sink: InkPathSink, samples: readonly InkSample[], nib: InkNib, nibAngle: number, from = 0, to = samples.length): void {
  const end = Math.min(to, samples.length);
  for (let index = Math.max(0, from); index < end; index += 1) {
    const sample = samples[index]!;
    const foot = nibFootprint(nib, sample, nibAngle);
    emitNib(sink, sample, foot);
    const previous = index > 0 ? samples[index - 1] : undefined;
    if (previous === undefined) continue;
    const dx = sample.x - previous.x;
    const dy = sample.y - previous.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) continue;
    const nx = -dy / length;
    const ny = dx / length;
    const previousFoot = nibFootprint(nib, previous, nibAngle);
    emitQuad(
      sink,
      support(previous.x, previous.y, previousFoot, nx, ny),
      support(sample.x, sample.y, foot, nx, ny),
      support(sample.x, sample.y, foot, -nx, -ny),
      support(previous.x, previous.y, previousFoot, -nx, -ny),
    );
  }
}

/** The swept outline of a whole stroke, for strokes whose brush paints a swept nib. */
export function sweepInkStroke(sink: InkPathSink, stroke: InkStroke): void {
  sweepStroke(sink, stroke.samples, outlineNib(INK_BRUSHES[stroke.brush]), stroke.nibAngle);
}

const responseUpperBound = (response: InkResponse): number => {
  if (response.kind === "piecewise") {
    return Math.max(...response.outputStops, ...(response.maxOutputStops ?? []), 1);
  }
  return Math.max(...response.output, ...(response.maxOutput ?? []), 1);
};

/**
 * How far beyond a sample centre the brush can paint, as a multiple of its width. Randomly
 * rotated dabs are bounded by their diagonal: their corners, not just their horizontal radius,
 * decide how much raster the stroke needs.
 */
export function brushReach(brush: InkBrush): number {
  if (brush.paint.kind !== "stamped") return 0.5;
  const paint = brush.paint;
  let aspect = 1;
  for (const response of brush.dynamics.aspectRatio ?? []) aspect *= responseUpperBound(response);
  const layerReach = (layer: InkStampLayer): number => {
    const fixed = layer.spin === "fixed" || layer.spin === "user";
    const widthRatio = fixed ? layer.stretch : 1;
    const lengthRatio = layer.tileLengthRatio !== undefined
      ? Math.max(layer.tileLengthRatio, layer.smallTileLengthRatio ?? 0) / 16
      : fixed ? aspect : layer.stretch * aspect;
    return Math.hypot(widthRatio, lengthRatio) / 2 + layer.scatter;
  };
  return Math.max(
    0.6,
    layerReach(paint),
    paint.secondary === undefined ? 0 : layerReach(paint.secondary),
    paint.capStartLengthRatio ?? 0,
    paint.capEndLengthRatio ?? 0,
  );
}

/** One terminal ribbon section as a round-ended span, for hit tests and fill barriers. */
export interface InkCapSpan {
  readonly a: Point;
  readonly b: Point;
  readonly radius: number;
  readonly start: boolean;
}

/** The painted terminal sections reaching beyond the first or last sample centre. */
export function strokeCapSpans(stroke: InkStroke): readonly InkCapSpan[] {
  const brush = INK_BRUSHES[stroke.brush];
  if (brush.paint.kind !== "stamped" || stroke.samples.length === 0) return [];
  const spans: InkCapSpan[] = [];
  const addLayer = (layer: InkStampLayer, layerIndex: 0 | 1): void => {
    const widthOf = (sample: InkSample) => layerIndex === 1 ? sample.width2 ?? sample.width : sample.width;
    const add = (start: boolean): void => {
      const ratio = start ? layer.capStartLengthRatio : layer.capEndLengthRatio;
      const variant = start ? layer.capStartVariant : layer.capEndVariant;
      if (ratio === undefined || variant === undefined) return;
      const sample = start ? stroke.samples[0]! : stroke.samples.at(-1)!;
      const width = widthOf(sample);
      const length = width * ratio;
      const overlap = Math.min(0.5, width * 0.04);
      const reach = length - overlap;
      if (!(reach > 0)) return;
      const angle = start ? stroke.samples[1]?.angle ?? sample.angle : sample.angle;
      const direction = start ? -1 : 1;
      spans.push({
        a: sample,
        b: { x: sample.x + Math.cos(angle) * reach * direction, y: sample.y + Math.sin(angle) * reach * direction },
        radius: width / 2,
        start,
      });
    };
    add(true);
    add(false);
  };
  addLayer(brush.paint, 0);
  if (brush.paint.secondary !== undefined) addLayer(brush.paint.secondary, 1);
  return spans;
}


interface StampFootprint {
  readonly stamp: InkStamp;
  readonly corners: readonly [Point, Point, Point, Point];
  readonly radius: number;
  readonly cos: number;
  readonly sin: number;
}

const strokeStamps = new WeakMap<InkStroke, readonly StampFootprint[]>();

function stampCorner(stamp: InkStamp, cos: number, sin: number, along: number, across: number): Point {
  const ux = cos, uy = sin;
  const vx = -uy, vy = ux;
  return {
    x: stamp.x + ux * along * stamp.length / 2 + vx * across * stamp.width / 2,
    y: stamp.y + uy * along * stamp.length / 2 + vy * across * stamp.width / 2,
  };
}

function paintedStamps(stroke: InkStroke): readonly StampFootprint[] {
  const known = strokeStamps.get(stroke);
  if (known !== undefined) return known;
  const brush = INK_BRUSHES[stroke.brush];
  if (brush.paint.kind !== "stamped") return [];
  const footprints: StampFootprint[] = [];
  createStampWalker(brush.paint, stroke.seed, stroke.nibAngle).walk(stroke.samples, stroke.samples.length, (stamp) => {
    const cos = Math.cos(stamp.rotation), sin = Math.sin(stamp.rotation);
    footprints.push({
      stamp,
      corners: [
        stampCorner(stamp, cos, sin, -1, -1), stampCorner(stamp, cos, sin, 1, -1),
        stampCorner(stamp, cos, sin, 1, 1), stampCorner(stamp, cos, sin, -1, 1),
      ],
      radius: Math.hypot(stamp.length, stamp.width) / 2,
      cos,
      sin,
    });
  }, true);
  strokeStamps.set(stroke, footprints);
  return footprints;
}

function pointInStamp(point: Point, footprint: StampFootprint): boolean {
  const { stamp, cos, sin } = footprint;
  const dx = point.x - stamp.x, dy = point.y - stamp.y;
  return Math.abs(dx * cos + dy * sin) <= stamp.length / 2 && Math.abs(-dx * sin + dy * cos) <= stamp.width / 2;
}

function capsuleTouchesStamp(a: Point, b: Point, radius: number, footprint: StampFootprint, segmentsNear: (a: Point, b: Point, c: Point, d: Point, distance: number) => boolean): boolean {
  if (distanceToSegment(footprint.stamp, a, b) > footprint.radius + radius) return false;
  if (pointInStamp(a, footprint) || pointInStamp(b, footprint)) return true;
  const corners = footprint.corners;
  for (let index = 0; index < 4; index += 1) {
    if (segmentsNear(a, b, corners[index]!, corners[(index + 1) % 4]!, radius)) return true;
  }
  return false;
}

/** The box the painted stroke stays inside, before erasures. */
export function strokeBounds(stroke: InkStroke): Rect {
  return samplesBounds(stroke.samples, brushReach(INK_BRUSHES[stroke.brush]));
}

/** The box of `samples`, each grown by `reach` times its width. */
export function samplesBounds(samples: readonly InkSample[], reach: number): Rect {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const sample of samples) {
    const r = sample.width * reach + (sample.edgeWidth ?? 0);
    if (sample.x - r < minX) minX = sample.x - r;
    if (sample.y - r < minY) minY = sample.y - r;
    if (sample.x + r > maxX) maxX = sample.x + r;
    if (sample.y + r > maxY) maxY = sample.y + r;
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : { x: 0, y: 0, width: 0, height: 0 };
}

/** Whether two boxes overlap or touch. */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

/** The smallest box holding all of `rects`, or undefined for none. */
export function unionRects(rects: readonly Rect[]): Rect | undefined {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x); minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width); maxY = Math.max(maxY, rect.y + rect.height);
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : undefined;
}

/** Distance from `point` to the segment a–b. */
export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2));
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

/** Whether `point` is on the stroke, allowing `tolerance` world units of slack. */
export function hitStroke(point: Point, stroke: InkStroke, tolerance = 2): boolean {
  const bounds = strokeBounds(stroke);
  if (point.x < bounds.x - tolerance || point.y < bounds.y - tolerance || point.x > bounds.x + bounds.width + tolerance || point.y > bounds.y + bounds.height + tolerance) return false;
  const samples = stroke.samples;
  if (samples.length === 1) return Math.hypot(point.x - samples[0]!.x, point.y - samples[0]!.y) <= samples[0]!.width / 2 + tolerance;
  for (let index = 1; index < samples.length; index += 1) {
    const a = samples[index - 1]!, b = samples[index]!;
    if (distanceToSegment(point, a, b) <= Math.max(a.width, b.width) / 2 + tolerance) return true;
  }
  return false;
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0);
}

/** Whether `point` is inside the closed polygon `ring`, by the even-odd rule. */
export function pointInPolygon(point: Point, ring: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Whether a lasso drawn as `ring` takes the stroke: any part of its line inside, or crossing the lasso. */
export function lassoTakesStroke(ring: readonly Point[], stroke: InkStroke): boolean {
  if (ring.length < 3 || stroke.samples.length === 0) return false;
  const lasso = samplesBounds(ring.map((point) => ({ ...point, time: 0, width: 0, alpha: 0, angle: 0 })), 0);
  if (!rectsIntersect(lasso, strokeBounds(stroke))) return false;
  if (stroke.samples.some((sample) => pointInPolygon(sample, ring))) return true;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    for (let index = 1; index < stroke.samples.length; index += 1) {
      if (segmentsCross(ring[j]!, ring[i]!, stroke.samples[index - 1]!, stroke.samples[index]!)) return true;
    }
  }
  return false;
}

/** Whether an eraser dragged along `path` with half-width `radius` touches the stroke. */
export function pathTouchesStroke(path: readonly Point[], radius: number, stroke: InkStroke): boolean {
  if (path.length === 0) return false;
  const bounds = strokeBounds(stroke);
  const reach = samplesBounds(path.map((point) => ({ ...point, time: 0, width: 0, alpha: 0, angle: 0 })), 0);
  if (!rectsIntersect({ x: reach.x - radius, y: reach.y - radius, width: reach.width + radius * 2, height: reach.height + radius * 2 }, bounds)) return false;
  const brush = INK_BRUSHES[stroke.brush];
  const nib = outlineNib(brush);
  const rotation = nib.kind === "oval" ? (nib.angle === "user" ? stroke.nibAngle : nib.fixedAngle) : 0;
  const aspect = nib.kind === "oval" ? Math.max(1e-3, nib.aspect) : 1;
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  // A swept oval becomes a round capsule in its own scaled frame. Affine-transforming both
  // segments keeps their intersections unchanged and stops a wide oval being hit-tested as a disc.
  const frame = (point: Point): Point => brush.paint.kind === "swept" && nib.kind === "oval"
    ? { x: point.x * cos + point.y * sin, y: (-point.x * sin + point.y * cos) / aspect }
    : point;
  const samples = stroke.samples.map((sample) => ({ ...sample, ...frame(sample) }));
  const framedPath = path.map(frame);
  const stampedReach = brush.paint.kind === "stamped" ? brushReach(brush) : 0.5;
  const segmentsNear = (a: Point, b: Point, c: Point, d: Point, distance: number): boolean =>
    distanceToSegment(c, a, b) <= distance || distanceToSegment(d, a, b) <= distance ||
    distanceToSegment(a, c, d) <= distance || distanceToSegment(b, c, d) <= distance || segmentsCross(a, b, c, d);
  for (let p = 0; p < framedPath.length; p += 1) {
    const a = framedPath[Math.max(0, p - 1)]!, b = framedPath[p]!;
    if (brush.paint.kind === "stamped") {
      for (const stamp of paintedStamps(stroke)) {
        if (capsuleTouchesStamp(a, b, radius, stamp, segmentsNear)) return true;
      }
    } else {
      for (let index = 0; index < samples.length; index += 1) {
        const s = samples[index]!;
        const t = samples[Math.min(samples.length - 1, index + 1)]!;
        const limit = radius + Math.max(s.width, t.width) * stampedReach + Math.max(s.edgeWidth ?? 0, t.edgeWidth ?? 0);
        if (segmentsNear(a, b, s, t, limit)) return true;
      }
    }
  }
  return false;
}

/**
 * Where a pointer near the ruler's edge is pulled to, or undefined when it is too far away or off
 * either end. A stroke that starts snapped stays on the line: hosts pass every point of it through.
 */
export function snapToRuler(point: Point, ruler: InkRuler, threshold: number): Point | undefined {
  const ux = Math.cos(ruler.angle), uy = Math.sin(ruler.angle);
  const dx = point.x - ruler.center.x, dy = point.y - ruler.center.y;
  const along = dx * ux + dy * uy;
  const across = -dx * uy + dy * ux;
  if (Math.abs(along) > ruler.length / 2 || Math.abs(across) > threshold) return undefined;
  return { x: ruler.center.x + ux * along, y: ruler.center.y + uy * along };
}

/** `point` mapped through `matrix`. */
export function applyMatrix(matrix: InkMatrix, point: Point): Point {
  return { x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f };
}

/** How much `matrix` scales lengths on average: the square root of its area scale. */
export function matrixScale(matrix: InkMatrix): number {
  return Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
}

/** The rotation part of `matrix`, in radians. */
export function matrixRotation(matrix: InkMatrix): number {
  return Math.atan2(matrix.b, matrix.a);
}
