// @vitest-environment node
// The connector geometry: pure functions over boxes, tested in Node with no DOM and no camera.
//
// Each test pins a property a drawing depends on. Route endpoints sit on the boundary of their own
// box and outside the other one. An elbow route is orthogonal. A degenerate pair gets an answer
// rather than an exception. An arrowhead never leaves the box the engine culls by. The random cases
// use a fixed seed, so a failure reproduces.

import { describe, expect, it } from "vite-plus/test";
import type { Point, Rect } from "../src/surface";
import {
  ARROW_HALF_WIDTH_FACTOR,
  ARROW_LENGTH_FACTOR,
  CONNECTOR_REACH_FACTOR,
  arrowTriangles,
  connectorBounds,
  connectorRoute,
  elbowRoute,
  exitPoint,
  overlaps,
  straightRoute,
} from "../src/connector";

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

/** A box with a positive size, placed inside a square of side `span` around the origin. */
function randomBox(next: () => number, span: number): Rect {
  return {
    x: (next() - 0.5) * span,
    y: (next() - 0.5) * span,
    width: 1 + next() * span / 4,
    height: 1 + next() * span / 4,
  };
}

/** Whether a point lies on the boundary of a box, within `eps`. */
function onBoundary(point: Point, box: Rect, eps = 1e-6): boolean {
  const inX = point.x >= box.x - eps && point.x <= box.x + box.width + eps;
  const inY = point.y >= box.y - eps && point.y <= box.y + box.height + eps;
  const onX = Math.abs(point.x - box.x) <= eps || Math.abs(point.x - (box.x + box.width)) <= eps;
  const onY = Math.abs(point.y - box.y) <= eps || Math.abs(point.y - (box.y + box.height)) <= eps;
  return inX && inY && (onX || onY);
}

/** Whether a point lies strictly inside a box, by more than `eps`. */
function strictlyInside(point: Point, box: Rect, eps = 1e-6): boolean {
  return (
    point.x > box.x + eps &&
    point.x < box.x + box.width - eps &&
    point.y > box.y + eps &&
    point.y < box.y + box.height - eps
  );
}

/** Whether every segment of a polyline is parallel to an axis. */
function axisParallel(points: readonly Point[]): boolean {
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (a === undefined || b === undefined) return false;
    if (a.x !== b.x && a.y !== b.y) return false;
  }
  return true;
}

describe("canvas: connector overlaps", () => {
  it("reports two boxes that share a region of positive area", () => {
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
  });

  it("does not report boxes that only touch along an edge or a corner", () => {
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 10, width: 10, height: 10 })).toBe(false);
  });

  it("reports one box inside another as overlapping", () => {
    expect(overlaps({ x: 0, y: 0, width: 20, height: 20 }, { x: 5, y: 5, width: 2, height: 2 })).toBe(true);
  });

  it("does not report disjoint boxes", () => {
    expect(overlaps({ x: 0, y: 0, width: 10, height: 10 }, { x: 50, y: 50, width: 10, height: 10 })).toBe(false);
  });
});

describe("canvas: connector exitPoint", () => {
  it("leaves through the right edge when the target is straight to the right", () => {
    const point = exitPoint({ x: 0, y: 0, width: 10, height: 10 }, { x: 100, y: 5 });
    expect(point.x).toBeCloseTo(10, 9);
    expect(point.y).toBeCloseTo(5, 9);
  });

  it("still answers on the boundary when the target lies inside the box", () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const point = exitPoint(box, { x: 6, y: 5 });
    expect(onBoundary(point, box)).toBe(true);
  });

  it("answers the centre when the target is the centre, which has no direction", () => {
    expect(exitPoint({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
  });

  it("answers the centre of a zero-size box, which is the only point it has", () => {
    expect(exitPoint({ x: 3, y: 4, width: 0, height: 0 }, { x: 100, y: 100 })).toEqual({ x: 3, y: 4 });
  });

  it("lands on the boundary for every direction of a random box", () => {
    const next = seeded(1);
    for (let trial = 0; trial < 5000; trial += 1) {
      const box = randomBox(next, 100);
      const toward = { x: (next() - 0.5) * 300, y: (next() - 0.5) * 300 };
      expect(onBoundary(exitPoint(box, toward), box)).toBe(true);
    }
  });
});

describe("canvas: connector straightRoute", () => {
  it("joins two boxes that touch along an edge with a zero-length route, not NaN", () => {
    // The two centres are (5,5) and (15,5); each end lands on the shared edge at x = 10.
    expect(straightRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toEqual([
      { x: 10, y: 5 },
      { x: 10, y: 5 },
    ]);
  });

  it("joins two separated boxes with a segment from each boundary to the other", () => {
    expect(straightRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 30, y: 0, width: 10, height: 10 })).toEqual([
      { x: 10, y: 5 },
      { x: 30, y: 5 },
    ]);
  });

  it("has no route for overlapping boxes", () => {
    expect(straightRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBeUndefined();
  });

  it("answers two coincident zero-size boxes with their one point, twice", () => {
    expect(straightRoute({ x: 5, y: 5, width: 0, height: 0 }, { x: 5, y: 5, width: 0, height: 0 })).toEqual([
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]);
  });

  it("has no route for a zero-size box inside another box", () => {
    expect(straightRoute({ x: 5, y: 5, width: 0, height: 0 }, { x: 0, y: 0, width: 20, height: 20 })).toBeUndefined();
  });

  it("puts every end on its own boundary and outside the other box, for random separated boxes", () => {
    const next = seeded(2);
    let routed = 0;
    for (let trial = 0; trial < 5000; trial += 1) {
      const from = randomBox(next, 100);
      const to = randomBox(next, 100);
      if (overlaps(from, to)) {
        expect(straightRoute(from, to)).toBeUndefined();
        continue;
      }
      const route = straightRoute(from, to);
      expect(route).toBeDefined();
      if (route === undefined) continue;
      routed += 1;
      const [start, end] = route;
      expect(onBoundary(start, from)).toBe(true);
      expect(onBoundary(end, to)).toBe(true);
      expect(strictlyInside(start, to)).toBe(false);
      expect(strictlyInside(end, from)).toBe(false);
    }
    expect(routed).toBeGreaterThan(0);
  });
});

describe("canvas: connector elbowRoute", () => {
  it("joins boxes on one horizontal line with a horizontal route", () => {
    const route = elbowRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 30, y: 0, width: 10, height: 10 });
    expect(route).toBeDefined();
    expect(route?.[0]).toEqual({ x: 10, y: 5 });
    expect(route?.[route.length - 1]).toEqual({ x: 30, y: 5 });
    expect(route?.every((point) => point.y === 5)).toBe(true);
  });

  it("joins boxes in one vertical column with a vertical route", () => {
    const route = elbowRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 30, width: 10, height: 10 });
    expect(route?.[0]).toEqual({ x: 5, y: 10 });
    expect(route?.[route.length - 1]).toEqual({ x: 5, y: 30 });
    expect(route?.every((point) => point.x === 5)).toBe(true);
  });

  it("runs along the axis with the larger centre distance when the boxes are separated on both", () => {
    // Centres (5,5) and (35,45): the vertical distance 40 beats the horizontal 30.
    expect(elbowRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 30, y: 40, width: 10, height: 10 })).toEqual([
      { x: 5, y: 10 },
      { x: 5, y: 25 },
      { x: 35, y: 25 },
      { x: 35, y: 40 },
    ]);
  });

  it("runs horizontally when the horizontal centre distance is the larger", () => {
    // Centres (5,5) and (35,10): horizontal 30 beats vertical 5.
    expect(elbowRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 30, y: 5, width: 10, height: 10 })).toEqual([
      { x: 10, y: 5 },
      { x: 20, y: 5 },
      { x: 20, y: 10 },
      { x: 30, y: 10 },
    ]);
  });

  it("has no route for overlapping boxes, rather than a diagonal fallback", () => {
    expect(elbowRoute({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBeUndefined();
  });

  it("answers two coincident zero-size boxes with their point twice", () => {
    expect(elbowRoute({ x: 5, y: 5, width: 0, height: 0 }, { x: 5, y: 5, width: 0, height: 0 })).toEqual([
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]);
  });

  it("has no route for a zero-size box inside another box", () => {
    expect(elbowRoute({ x: 5, y: 5, width: 0, height: 0 }, { x: 0, y: 0, width: 20, height: 20 })).toBeUndefined();
  });

  it("keeps every segment axis-parallel and both ends on their own boxes, for random separated boxes", () => {
    const next = seeded(3);
    for (let trial = 0; trial < 5000; trial += 1) {
      const from = randomBox(next, 100);
      const to = randomBox(next, 100);
      if (overlaps(from, to)) continue;
      const route = elbowRoute(from, to);
      expect(route).toBeDefined();
      if (route === undefined) continue;
      expect(route.length).toBeGreaterThanOrEqual(2);
      expect(axisParallel(route)).toBe(true);
      expect(onBoundary(route[0] as Point, from)).toBe(true);
      expect(onBoundary(route[route.length - 1] as Point, to)).toBe(true);
    }
  });
});

describe("canvas: connector connectorRoute", () => {
  it("dispatches to the straight or the elbow route by routing", () => {
    const from = { x: 0, y: 0, width: 10, height: 10 };
    const to = { x: 30, y: 40, width: 10, height: 10 };
    expect(connectorRoute("straight", from, to)).toEqual(straightRoute(from, to));
    expect(connectorRoute("elbow", from, to)).toEqual(elbowRoute(from, to));
  });

  it("has no route for a non-finite endpoint, under either routing", () => {
    const good = { x: 0, y: 0, width: 10, height: 10 };
    const broken = { x: Number.NaN, y: 0, width: 10, height: 10 };
    const endless = { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 10 };
    for (const routing of ["straight", "elbow"] as const) {
      expect(connectorRoute(routing, broken, good)).toBeUndefined();
      expect(connectorRoute(routing, good, endless)).toBeUndefined();
    }
  });

  it("has no route for a box with a negative size", () => {
    expect(connectorRoute("straight", { x: 0, y: 0, width: -10, height: 10 }, { x: 30, y: 0, width: 10, height: 10 })).toBeUndefined();
  });
});

describe("canvas: connector connectorBounds", () => {
  it("contains every route point, grown by the reach on every side", () => {
    const route: Point[] = [
      { x: 10, y: 5 },
      { x: 20, y: 5 },
      { x: 20, y: 30 },
    ];
    const box = connectorBounds(route, 2);
    const reach = CONNECTOR_REACH_FACTOR * 2;
    expect(box).toEqual({ x: 10 - reach, y: 5 - reach, width: 10 + reach * 2, height: 25 + reach * 2 });
    for (const point of route) {
      expect(point.x).toBeGreaterThanOrEqual(box.x);
      expect(point.x).toBeLessThanOrEqual(box.x + box.width);
      expect(point.y).toBeGreaterThanOrEqual(box.y);
      expect(point.y).toBeLessThanOrEqual(box.y + box.height);
    }
  });

  it("has positive area for a single point and for a zero-length route", () => {
    expect(connectorBounds([{ x: 3, y: 4 }], 2).width).toBeGreaterThan(0);
    const degenerate = connectorBounds([{ x: 3, y: 4 }, { x: 3, y: 4 }], 2);
    expect(degenerate.width).toBeGreaterThan(0);
    expect(degenerate.height).toBeGreaterThan(0);
  });
});

describe("canvas: connector arrowTriangles", () => {
  const line: Point[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];

  it("draws nothing for no arrow", () => {
    expect(arrowTriangles(line, "none", 2)).toEqual([]);
  });

  it("draws one triangle for an end or a start arrow, and two for both", () => {
    expect(arrowTriangles(line, "end", 2)).toHaveLength(1);
    expect(arrowTriangles(line, "start", 2)).toHaveLength(1);
    expect(arrowTriangles(line, "both", 2)).toHaveLength(2);
  });

  it("puts the end arrow's tip on the last point, with its base back along the segment", () => {
    // Stroke width 2: the arrow is 10 long and 5 across each side of its base.
    const [triangle] = arrowTriangles(line, "end", 2);
    expect(triangle?.[0]).toEqual({ x: 100, y: 0 });
    const wings = [triangle?.[1], triangle?.[2]];
    expect(wings).toEqual(
      expect.arrayContaining([
        { x: 100 - 2 * ARROW_LENGTH_FACTOR, y: 2 * ARROW_HALF_WIDTH_FACTOR },
        { x: 100 - 2 * ARROW_LENGTH_FACTOR, y: -2 * ARROW_HALF_WIDTH_FACTOR },
      ]),
    );
  });

  it("puts the start arrow's tip on the first point, pointing back along the first segment", () => {
    const [triangle] = arrowTriangles(line, "start", 2);
    expect(triangle?.[0]).toEqual({ x: 0, y: 0 });
    expect(triangle?.[1]?.x).toBeCloseTo(2 * ARROW_LENGTH_FACTOR, 9);
    expect(triangle?.[2]?.x).toBeCloseTo(2 * ARROW_LENGTH_FACTOR, 9);
  });

  it("omits an arrow whose segment has no length, rather than guessing a direction", () => {
    expect(arrowTriangles([{ x: 4, y: 4 }, { x: 4, y: 4 }], "end", 2)).toEqual([]);
    expect(arrowTriangles([{ x: 4, y: 4 }], "both", 2)).toEqual([]);
    expect(arrowTriangles([], "end", 2)).toEqual([]);
  });

  it("keeps every arrowhead vertex inside the connector's bounds, for random nearby endpoints", () => {
    // Violations are counted in the loop and asserted once: a per-vertex expect is a hundred thousand
    // assertions, which is slow enough under coverage to time the test out, and says nothing extra.
    const next = seeded(4);
    let outside = 0;
    let checked = 0;
    for (let trial = 0; trial < 20000; trial += 1) {
      const strokeWidth = 0.5 + next() * 8;
      const a: Point = { x: next() * 100, y: next() * 100 };
      // A nearby endpoint: the worst case for the arrow's reach against the box.
      const b: Point = { x: a.x + (next() - 0.5) * 20, y: a.y + (next() - 0.5) * 20 };
      if (a.x === b.x && a.y === b.y) continue;
      const points = [a, b];
      const box = connectorBounds(points, strokeWidth);
      for (const triangle of arrowTriangles(points, "both", strokeWidth)) {
        for (const vertex of triangle) {
          checked += 1;
          const inside =
            vertex.x >= box.x - 1e-9 &&
            vertex.x <= box.x + box.width + 1e-9 &&
            vertex.y >= box.y - 1e-9 &&
            vertex.y <= box.y + box.height + 1e-9;
          if (!inside) outside += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(outside).toBe(0);
  });
});

describe("canvas: the package entry in Node", () => {
  it("imports the connector surface without a DOM", async () => {
    const entry = await import("../src/index");
    expect(typeof entry.deriveConnectors).toBe("function");
    expect(typeof entry.createDraftDocument).toBe("function");
    expect(typeof entry.connectorRoute).toBe("function");
    expect(typeof entry.connectorTool).toBe("function");
    // A cold import transforms the whole package entry, which takes longer than the
    // default timeout while the other packages' suites run in parallel.
  }, 30_000);
});
