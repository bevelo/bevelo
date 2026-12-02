// @vitest-environment node
// The curved connector: control points, sampling, the box that covers the curve, and the hit test on it.
// Pure geometry, tested in Node. What is pinned is what a drawing depends on:
//
// - the control points leave each end along its outward direction, so the curve bows the way the anchors say;
// - the sampled polyline is dense enough that no chord is longer than CURVE_STEP_WORLD (for curves short
//   enough that the segment count is not capped), and its ends are exactly the curve's ends;
// - the box the connector stores contains every point of the curve, so culling and dirty rects are exact;
// - a point on the curve hits the connector, and a point a step beyond the hit reach does not.
//
// The chord-to-curve deviation is not a theorem here: it is measured against a 4096-segment reference on a
// fixed set of fixtures, and the test says so. The random cases use a fixed seed.

import { describe, expect, it } from "vite-plus/test";
import type { Point, Rect } from "../src/surface";
import {
  CONNECTOR_HIT_SLOP,
  CURVE_HANDLE_RATIO,
  CURVE_MAX_SEGMENTS,
  CURVE_MIN_SEGMENTS,
  CURVE_STEP_WORLD,
  connectorBounds,
  connectorExtent,
  connectorHit,
  connectorRoute,
  curvedControls,
  curvedRoute,
} from "../src/connector";
import type { ConnectorAnchor, ConnectorAnchors } from "../src/connector";

/** A small seeded generator (mulberry32): the same sequence every run, in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A box literal, for readability in expectations. */
function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/** The point at parameter `t` of the cubic `[P0, C1, C2, P3]`, by the Bernstein form. */
function bezier(controls: readonly [Point, Point, Point, Point], t: number): Point {
  const [p0, c1, c2, p3] = controls;
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

/** A dense reference of the curve: `segments + 1` points, evenly spaced in the parameter. */
function reference(controls: readonly [Point, Point, Point, Point], segments: number): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= segments; index += 1) points.push(bezier(controls, index / segments));
  return points;
}

/** The distance from a point to a polyline: the least distance to any of its segments. */
function distanceToPolyline(point: Point, route: readonly Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index + 1 < route.length; index += 1) {
    const a = route[index];
    const b = route[index + 1];
    if (a === undefined || b === undefined) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    let t = 0;
    if (lengthSquared > 0) t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t)));
  }
  return best;
}

/** The sampled route's leg lengths, between consecutive points. */
function chords(route: readonly Point[]): number[] {
  const out: number[] = [];
  for (let index = 1; index < route.length; index += 1) {
    const a = route[index - 1];
    const b = route[index];
    if (a === undefined || b === undefined) continue;
    out.push(Math.hypot(b.x - a.x, b.y - a.y));
  }
  return out;
}

/** Control points as a tuple, for the fixtures below. */
function controlsOf(points: readonly Point[]): [Point, Point, Point, Point] {
  const [p0, c1, c2, p3] = points;
  if (p0 === undefined || c1 === undefined || c2 === undefined || p3 === undefined) throw new Error("four points");
  return [p0, c1, c2, p3];
}

/** A point at (x, y) for the expectations. */
function at(x: number, y: number): Point {
  return { x, y };
}

describe("canvas: curve constants", () => {
  it("are the values the curved routing is specified with", () => {
    expect(CURVE_HANDLE_RATIO).toBe(0.4);
    expect(CURVE_STEP_WORLD).toBe(4);
    expect(CURVE_MIN_SEGMENTS).toBe(8);
    expect(CURVE_MAX_SEGMENTS).toBe(256);
  });
});

describe("canvas: curvedControls, the handles by direction", () => {
  // A at x 0..100 and B at x 300..400, both 100 tall, so the ends of an unanchored curve are (100,50) and (300,50).
  const A = box(0, 0, 100, 100);
  const B = box(300, 0, 100, 100);

  it("an unanchored curve runs along the chord, with handles a 0.4 share of the chord long", () => {
    expect(curvedControls(A, B)).toEqual([at(100, 50), at(180, 50), at(220, 50), at(300, 50)]);
  });

  it("an end at the centre, or at a normalised point, has no outward direction, so it takes the chord", () => {
    // The chord from the centre (50,50) to (300,50) is 250 long; its handles are 100.
    const expected = [at(50, 50), at(150, 50), at(200, 50), at(300, 50)];
    expect(curvedControls(A, B, { from: "centre" })).toEqual(expected);
    expect(curvedControls(A, B, { from: { x: 0.5, y: 0.5 } })).toEqual(expected);
  });

  it("an unset or unknown end is the same as no anchor", () => {
    const plain = curvedControls(A, B);
    expect(curvedControls(A, B, { from: undefined, to: undefined })).toEqual(plain);
    expect(curvedControls(A, B, { from: "banana" as ConnectorAnchor })).toEqual(plain);
  });

  it("a west anchor on the start leaves westward, and an unanchored end arrives along the chord", () => {
    // From the west edge (0,50) to (300,50): chord 300, handles 120. The start leaves to the left; the
    // unanchored end's handle points back along the chord, so it sits 120 to the left of the end.
    const controls = curvedControls(A, B, { from: "w" });
    expect(controls).toEqual([at(0, 50), at(-120, 50), at(180, 50), at(300, 50)]);
  });

  it("a north anchor leaves upward, and a north anchor on the end is entered from above", () => {
    // From the top of A (50,0) to the top of B (350,0): chord 300, handles 120. Both handles go up.
    const controls = curvedControls(A, B, { from: "n", to: "n" });
    expect(controls).toEqual([at(50, 0), at(50, -120), at(350, -120), at(350, 0)]);
  });

  it("a south-east corner leaves along the unit diagonal, and a south-west corner enters along its own", () => {
    // From the bottom-right corner (100,100) to the bottom-left corner (300,100): chord 200, handles 80.
    const c = Math.SQRT1_2 * 80;
    const controls = curvedControls(A, B, { from: "se", to: "sw" });
    expect(controls?.[0]).toEqual(at(100, 100));
    expect(controls?.[1].x).toBeCloseTo(100 + c, 9);
    expect(controls?.[1].y).toBeCloseTo(100 + c, 9);
    expect(controls?.[2].x).toBeCloseTo(300 - c, 9);
    expect(controls?.[2].y).toBeCloseTo(100 + c, 9);
    expect(controls?.[3]).toEqual(at(300, 100));
  });

  it("every named edge and corner leaves along a unit vector, for the same two boxes", () => {
    const names = ["n", "e", "s", "w", "nw", "ne", "se", "sw"] as const;
    for (const name of names) {
      const controls = curvedControls(A, B, { from: name });
      expect(controls).toBeDefined();
      const [p0, c1] = controls ?? [at(0, 0), at(0, 0), at(0, 0), at(0, 0)];
      // The handle is 0.4 of the chord, and the chord is measured from the start to the end.
      const chord = Math.hypot(300 - p0.x, 50 - p0.y);
      expect(Math.hypot(c1.x - p0.x, c1.y - p0.y)).toBeCloseTo(CURVE_HANDLE_RATIO * chord, 9);
    }
  });
});

describe("canvas: curvedControls, refusals and degenerate input", () => {
  it("has no curve for overlapping or nested boxes, as for straight and elbow", () => {
    expect(curvedControls(box(0, 0, 100, 100), box(50, 50, 100, 100))).toBeUndefined();
    expect(curvedControls(box(0, 0, 100, 100), box(50, 50, 10, 10))).toBeUndefined();
  });

  it("has no curve for a box with a non-finite or negative size", () => {
    expect(curvedControls(box(Number.NaN, 0, 1, 1), box(10, 0, 1, 1))).toBeUndefined();
    expect(curvedControls(box(0, 0, -1, 1), box(10, 0, 1, 1))).toBeUndefined();
  });

  it("answers the zero-length curve [P0, C1, C2, P3] with the two coincident ends, for touching boxes", () => {
    // Touching along x = 100: both ends are (100,50), so there is no chord and no direction.
    const controls = curvedControls(box(0, 0, 100, 100), box(100, 0, 100, 100));
    expect(controls).toEqual([at(100, 50), at(100, 50), at(100, 50), at(100, 50)]);
  });

  it("a zero-length curve samples to its two ends and nothing else", () => {
    const controls = controlsOf([at(4, 4), at(4, 4), at(4, 4), at(4, 4)]);
    expect(curvedRoute(controls)).toEqual([at(4, 4), at(4, 4)]);
  });

  it("has no curve when the two ends are further apart than the largest finite number (through exitPoint's overflow)", () => {
    // The centres differ by 3.4e308: exitPoint's ray overflows, and the result must not carry NaN.
    const controls = curvedControls(box(-1.7e308, 0, 1, 1), box(1.7e308, 0, 1, 1));
    expect(controls).toBeUndefined();
    expect(connectorRoute("curved", box(-1.7e308, 0, 1, 1), box(1.7e308, 0, 1, 1))).toBeUndefined();
  });

  it("has no curve when the two ends are further apart than the largest finite number, with both ends anchored at their centres", () => {
    const anchors: ConnectorAnchors = { from: "centre", to: "centre" };
    expect(curvedControls(box(-1.7e308, 0, 1, 1), box(1.7e308, 0, 1, 1), anchors)).toBeUndefined();
  });

  it("has no curve when the chord's length overflows Math.hypot, with diagonal ends of 1.5e308", () => {
    // Math.hypot(1.5e308, 1.5e308) is Infinity, although each coordinate is finite.
    expect(Math.hypot(1.5e308, 1.5e308)).toBe(Number.POSITIVE_INFINITY);
    const controls = curvedControls(box(0, 0, 1, 1), box(1.5e308, 1.5e308, 1, 1));
    expect(controls).toBeUndefined();
  });
});

describe("canvas: curvedRoute, the sampled polyline", () => {
  it("has between nine and 257 points for every curve, with the ends exactly the curve's ends", () => {
    const next = seeded(5);
    for (let index = 0; index < 200; index += 1) {
      const controls = controlsOf([
        at((next() - 0.5) * 400, (next() - 0.5) * 400),
        at((next() - 0.5) * 400, (next() - 0.5) * 400),
        at((next() - 0.5) * 400, (next() - 0.5) * 400),
        at((next() - 0.5) * 400, (next() - 0.5) * 400),
      ]);
      const route = curvedRoute(controls);
      if (route === undefined) continue;
      expect(route.length).toBeGreaterThanOrEqual(2);
      if (route.length > 2) {
        expect(route.length).toBeGreaterThanOrEqual(9);
        expect(route.length).toBeLessThanOrEqual(257);
      }
      expect(route[0]).toEqual(controls[0]);
      expect(route[route.length - 1]).toEqual(controls[3]);
    }
  });

  it("no sampled chord is longer than CURVE_STEP_WORLD, for curves whose legs are at most 341 world units", () => {
    // Each chord is at most 3M/N, and N is at least 3M/CURVE_STEP_WORLD, so chords are at most the step.
    const next = seeded(17);
    let checked = 0;
    for (let index = 0; index < 300; index += 1) {
      const controls = controlsOf([
        at((next() - 0.5) * 300, (next() - 0.5) * 300),
        at((next() - 0.5) * 300, (next() - 0.5) * 300),
        at((next() - 0.5) * 300, (next() - 0.5) * 300),
        at((next() - 0.5) * 300, (next() - 0.5) * 300),
      ]);
      const longest = Math.max(
        Math.hypot(controls[1].x - controls[0].x, controls[1].y - controls[0].y),
        Math.hypot(controls[2].x - controls[1].x, controls[2].y - controls[1].y),
        Math.hypot(controls[3].x - controls[2].x, controls[3].y - controls[2].y),
      );
      if (longest > 341) continue;
      const route = curvedRoute(controls);
      if (route === undefined || route.length < 3) continue;
      checked += 1;
      for (const chord of chords(route)) expect(chord).toBeLessThanOrEqual(CURVE_STEP_WORLD + 1e-9);
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("samples a curve of short legs at the minimum of eight segments, nine points", () => {
    const controls = controlsOf([at(0, 0), at(3, 0), at(6, 0), at(9, 0)]);
    expect(curvedRoute(controls)?.length).toBe(CURVE_MIN_SEGMENTS + 1);
  });

  it("caps a curve of legs past 341 world units at 256 segments, which is 257 points, and says so by the count", () => {
    // Legs of 400: the step would ask for 300 segments, and the cap holds it at 256.
    const controls = controlsOf([at(0, 0), at(400, 0), at(800, 0), at(1200, 0)]);
    const route = curvedRoute(controls);
    expect(route?.length).toBe(CURVE_MAX_SEGMENTS + 1);
    expect(route?.[0]).toEqual(at(0, 0));
    expect(route?.[route.length - 1]).toEqual(at(1200, 0));
  });

  it("a zero-length curve answers [P0, P3] without sampling", () => {
    const controls = controlsOf([at(4, 4), at(9, 9), at(0, 0), at(4, 4)]);
    expect(curvedRoute(controls)).toEqual([at(4, 4), at(4, 4)]);
  });

  it("answers undefined, not NaN, for a control point that is not finite", () => {
    expect(curvedRoute(controlsOf([at(0, 0), at(Number.NaN, 0), at(2, 0), at(3, 0)]))).toBeUndefined();
  });

  it("answers undefined when the longest leg overflows", () => {
    expect(curvedRoute(controlsOf([at(-1.7e308, 0), at(1.7e308, 0), at(0, 0), at(1, 0)]))).toBeUndefined();
  });
});

describe("canvas: curvedRoute, deviation from the curve (measured, not proven)", () => {
  // Fixtures whose ends turn away from the chord, so the curve really bends. Each is an anchored curve
  // between two boxes. The expected curve is a 4096-segment sampling of the Bernstein form, not of curvedRoute.
  const fixtures: Array<{ readonly label: string; readonly from: Rect; readonly to: Rect; readonly anchors: ConnectorAnchors }> = [
    { label: "east to north, down and right", from: box(0, 0, 100, 100), to: box(300, 200, 100, 100), anchors: { from: "e", to: "n" } },
    { label: "south to east, down and right", from: box(0, 0, 100, 100), to: box(300, 200, 100, 100), anchors: { from: "s", to: "e" } },
    { label: "north-west corner to north-west corner", from: box(0, 0, 100, 100), to: box(300, 0, 100, 100), anchors: { from: "nw", to: "nw" } },
    { label: "east to west, tall gap", from: box(0, 0, 80, 60), to: box(260, 300, 80, 60), anchors: { from: "e", to: "w" } },
  ];

  it.each(fixtures)("stays within 0.5 world units of the curve, for $label", ({ from, to, anchors }) => {
    const controls = curvedControls(from, to, anchors);
    expect(controls).toBeDefined();
    if (controls === undefined) return;
    const route = curvedRoute(controls);
    expect(route).toBeDefined();
    if (route === undefined) return;
    let worst = 0;
    for (const point of reference(controls, 4096)) {
      worst = Math.max(worst, distanceToPolyline(point, route));
    }
    expect(worst).toBeLessThanOrEqual(0.5);
  });
});

describe("canvas: connectorExtent for a curve covers the curve", () => {
  const from = box(0, 0, 100, 100);
  const to = box(300, 200, 100, 100);
  const anchors: ConnectorAnchors = { from: "e", to: "n" };

  it("is the control polygon, and its box contains every point of the curve and every control point", () => {
    const extent = connectorExtent("curved", from, to, anchors);
    expect(extent).toBeDefined();
    if (extent === undefined) return;
    const controls = controlsOf(extent);
    const xs = extent.map((point) => point.x);
    const ys = extent.map((point) => point.y);
    const box2 = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    for (const point of reference(controls, 4096)) {
      expect(point.x).toBeGreaterThanOrEqual(box2.minX - 1e-9);
      expect(point.x).toBeLessThanOrEqual(box2.maxX + 1e-9);
      expect(point.y).toBeGreaterThanOrEqual(box2.minY - 1e-9);
      expect(point.y).toBeLessThanOrEqual(box2.maxY + 1e-9);
    }
  });

  it("stores a box, with the stroke and arrows included, that contains every sampled point of the route", () => {
    const extent = connectorExtent("curved", from, to, anchors);
    const route = connectorRoute("curved", from, to, anchors);
    expect(extent).toBeDefined();
    expect(route).toBeDefined();
    if (extent === undefined || route === undefined) return;
    const stored = connectorBounds(extent, 2);
    for (const point of route) {
      expect(point.x).toBeGreaterThanOrEqual(stored.x);
      expect(point.x).toBeLessThanOrEqual(stored.x + stored.width);
      expect(point.y).toBeGreaterThanOrEqual(stored.y);
      expect(point.y).toBeLessThanOrEqual(stored.y + stored.height);
    }
  });
});

describe("canvas: connectorHit on a curve", () => {
  // The straight-looking curve between two boxes on one line: its handles are on the chord, so it is the segment
  // from (100,50) to (300,50). The hit reach is strokeWidth/2 + CONNECTOR_HIT_SLOP.
  const from = box(0, 0, 100, 100);
  const to = box(300, 0, 100, 100);
  const strokeWidth = 2;
  const reach = strokeWidth / 2 + CONNECTOR_HIT_SLOP;

  it("hits both ends of the curve, since the route's first and last points are the curve's ends", () => {
    const route = connectorRoute("curved", from, to);
    expect(route).toBeDefined();
    if (route === undefined) return;
    expect(connectorHit(route, strokeWidth, at(100, 50))).toBe(true);
    expect(connectorHit(route, strokeWidth, at(300, 50))).toBe(true);
  });

  it("hits the points of the line within the reach, and misses one just past it", () => {
    const route = connectorRoute("curved", from, to);
    if (route === undefined) throw new Error("the fixture has a curve");
    expect(connectorHit(route, strokeWidth, at(200, 50 + reach - 0.5))).toBe(true);
    expect(connectorHit(route, strokeWidth, at(200, 50 + reach + 1))).toBe(false);
  });

  it("hits every point of a bent curve's dense reference that lies on it, and misses a point a unit past the reach", () => {
    // A bent curve: from the east of A to the north of a box below-right of it.
    const bentFrom = box(0, 0, 100, 100);
    const bentTo = box(300, 200, 100, 100);
    const anchors: ConnectorAnchors = { from: "e", to: "n" };
    const controls = curvedControls(bentFrom, bentTo, anchors);
    const route = connectorRoute("curved", bentFrom, bentTo, anchors);
    expect(controls).toBeDefined();
    expect(route).toBeDefined();
    if (controls === undefined || route === undefined) return;
    for (const point of reference(controls, 64)) {
      expect(connectorHit(route, strokeWidth, point)).toBe(true);
    }
    // A point off the curve, at a distance clearly beyond the reach: the dense reference says so, and the hit agrees.
    const mid = bezier(controls, 0.5);
    const offset = at(mid.x + 40, mid.y - 40);
    const distance = distanceToPolyline(offset, reference(controls, 4096));
    expect(distance).toBeGreaterThan(reach + 1);
    expect(connectorHit(route, strokeWidth, offset)).toBe(false);
  });

  it("answers false, for a non-finite point, and for the empty route", () => {
    const route = connectorRoute("curved", from, to);
    if (route === undefined) throw new Error("the fixture has a curve");
    expect(connectorHit(route, strokeWidth, at(Number.NaN, 50))).toBe(false);
    expect(connectorHit([], strokeWidth, at(200, 50))).toBe(false);
  });
});
