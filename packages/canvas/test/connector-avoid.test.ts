// The avoiding elbow: it keeps the plain elbow when nothing is in the way, steps around boxes that
// are, with as few bends as the layout allows, is deterministic, and falls back to the plain elbow
// when it cannot route or runs past a budget.

import { describe, expect, it } from "vite-plus/test";
import type { Point, Rect } from "../src/surface";
import {
  avoidObstacles,
  avoidRegion,
  connectorRoute,
  ELBOW_AVOID_CLEARANCE,
  elbowAvoidRoute,
  elbowRoute,
} from "../src/connector";
import { orthogonalRoute, polylineCrosses, segmentCrosses } from "../src/connector-avoid";

function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/** The number of direction changes along a polyline. */
function bends(points: readonly Point[]): number {
  let count = 0;
  for (let index = 1; index + 1 < points.length; index += 1) {
    const a = points[index - 1]!;
    const b = points[index]!;
    const c = points[index + 1]!;
    const first = a.x === b.x ? "v" : "h";
    const second = b.x === c.x ? "v" : "h";
    if (first !== second) count += 1;
  }
  return count;
}

/** Every segment is horizontal or vertical. */
function orthogonal(points: readonly Point[]): boolean {
  for (let index = 0; index + 1 < points.length; index += 1) {
    const a = points[index]!;
    const b = points[index + 1]!;
    if (a.x !== b.x && a.y !== b.y) return false;
  }
  return true;
}

function inside(point: Point, rect: Rect): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

const from = box(0, 0, 50, 50);
const to = box(300, 0, 50, 50);
const wall = box(140, -20, 40, 90);

describe("segmentCrosses", () => {
  it("counts the interior and not the edges", () => {
    const b = box(0, 0, 10, 10);
    expect(segmentCrosses({ x: -5, y: 5 }, { x: 15, y: 5 }, b)).toBe(true);
    expect(segmentCrosses({ x: -5, y: 0 }, { x: 15, y: 0 }, b)).toBe(false);
    expect(segmentCrosses({ x: 10, y: -5 }, { x: 10, y: 15 }, b)).toBe(false);
    expect(segmentCrosses({ x: 5, y: -5 }, { x: 5, y: 1 }, b)).toBe(true);
    expect(segmentCrosses({ x: -5, y: 5 }, { x: 0, y: 5 }, b)).toBe(false);
  });
});

describe("elbowAvoidRoute", () => {
  it("is the plain elbow when no obstacle is given", () => {
    expect(elbowAvoidRoute(from, to, [])).toEqual(elbowRoute(from, to));
    expect(connectorRoute("elbow-avoid", from, to)).toEqual(elbowRoute(from, to));
  });

  it("is the plain elbow when the obstacles are out of its way", () => {
    const aside = box(140, 200, 40, 40);
    expect(elbowAvoidRoute(from, to, [aside])).toEqual(elbowRoute(from, to));
  });

  it("does not change the plain elbow routing", () => {
    expect(connectorRoute("elbow", from, to, undefined, [wall])).toEqual(elbowRoute(from, to));
  });

  it("finds an orthogonal path around a box in the way", () => {
    const plain = elbowRoute(from, to)!;
    expect(polylineCrosses(plain, wall)).toBe(true);
    const route = elbowAvoidRoute(from, to, [wall])!;
    expect(route).toBeDefined();
    expect(orthogonal(route)).toBe(true);
    expect(polylineCrosses(route, wall)).toBe(false);
    // It keeps its clearance: the grown box is not crossed either.
    const grownWall = box(
      wall.x - ELBOW_AVOID_CLEARANCE,
      wall.y - ELBOW_AVOID_CLEARANCE,
      wall.width + ELBOW_AVOID_CLEARANCE * 2,
      wall.height + ELBOW_AVOID_CLEARANCE * 2,
    );
    expect(polylineCrosses(route, grownWall)).toBe(false);
    // It starts on From and ends on To, and does not run through either.
    expect(inside(route[0]!, from)).toBe(true);
    expect(inside(route[route.length - 1]!, to)).toBe(true);
    expect(polylineCrosses(route, from)).toBe(false);
    expect(polylineCrosses(route, to)).toBe(false);
  });

  it("goes over or under a single wall with two bends, the fewest possible", () => {
    const route = elbowAvoidRoute(from, to, [wall])!;
    expect(bends(route)).toBe(2);
  });

  it("is deterministic: the same input gives the same route, whatever the obstacle order", () => {
    const others = [wall, box(200, 100, 30, 30), box(80, -60, 20, 20)];
    const first = elbowAvoidRoute(from, to, others);
    const second = elbowAvoidRoute(from, to, [...others].reverse());
    expect(second).toEqual(first);
    expect(elbowAvoidRoute(from, to, others)).toEqual(first);
  });

  it("threads between several obstacles without crossing any", () => {
    const obstacles = [box(100, -40, 20, 80), box(180, 10, 20, 90), box(240, -60, 20, 70)];
    const route = elbowAvoidRoute(from, to, obstacles)!;
    expect(orthogonal(route)).toBe(true);
    for (const obstacle of obstacles) expect(polylineCrosses(route, obstacle)).toBe(false);
  });

  it("stays inside the region it searches", () => {
    const region = avoidRegion(from, to);
    const route = elbowAvoidRoute(from, to, [wall])!;
    for (const point of route) expect(inside(point, region)).toBe(true);
  });

  it("leaves from an anchored end's anchor", () => {
    const route = elbowAvoidRoute(from, to, [wall], { from: "s", to: "s" })!;
    expect(route[0]).toEqual({ x: 25, y: 50 });
    expect(route[route.length - 1]).toEqual({ x: 325, y: 50 });
    expect(polylineCrosses(route, wall)).toBe(false);
    expect(bends(route)).toBe(2);
  });

  it("falls back to the plain elbow when the obstacle blocks the whole region", () => {
    const region = avoidRegion(from, to);
    const barrier = box(140, region.y - 10, 40, region.height + 20);
    expect(elbowAvoidRoute(from, to, [barrier])).toEqual(elbowRoute(from, to));
  });

  it("falls back when the obstacle budget is exceeded", () => {
    expect(elbowAvoidRoute(from, to, [wall, box(200, 100, 10, 10)], undefined, { maxObstacles: 1 })).toEqual(
      elbowRoute(from, to),
    );
  });

  it("falls back when the search budget runs out", () => {
    expect(elbowAvoidRoute(from, to, [wall], undefined, { maxExpansions: 2 })).toEqual(elbowRoute(from, to));
  });

  it("has no route where the plain elbow has none", () => {
    expect(elbowAvoidRoute(from, box(10, 10, 50, 50), [wall])).toBeUndefined();
  });
});

describe("avoidObstacles", () => {
  it("ignores boxes outside the region and boxes that overlap an endpoint", () => {
    const far = box(2000, 2000, 10, 10);
    const frame = box(-20, -20, 400, 100);
    expect(avoidObstacles(from, to, [wall, far, frame])).toEqual([wall]);
  });
});

describe("orthogonalRoute", () => {
  it("answers undefined when no port has a usable stub", () => {
    const area = box(0, 0, 100, 100);
    const blocked = [box(0, 0, 100, 100)];
    const port = { point: { x: 50, y: 50 }, heading: "e" as const, stub: { x: 60, y: 50 }, own: -1 };
    expect(
      orthogonalRoute({ area, blocked, starts: [port], ends: [port], bendCost: 10, maxExpansions: 100 }),
    ).toBeUndefined();
  });
});
