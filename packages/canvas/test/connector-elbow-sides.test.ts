// @vitest-environment node
// An elbow leaves and enters each box straight out of the side its end is anchored to, and never runs
// through either box, for every pair of sides and every way two boxes can sit beside each other.

import { describe, expect, it } from "vite-plus/test";
import type { Point, Rect } from "../src/surface";
import { ARROW_LENGTH_FACTOR, anchorPoint, connectorGeometry, elbowRoute } from "../src/connector";
import type { ConnectorAnchor, ConnectorAnchors } from "../src/connector";
import { polylineCrosses } from "../src/connector-avoid";

const SIDES = ["n", "e", "s", "w"] as const;
type Side = (typeof SIDES)[number];
const OUT: Record<Side, Point> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } };
const PAIRS = SIDES.flatMap((from) => SIDES.map((to) => [from, to] as const));

const A: Rect = { x: 0, y: 0, width: 100, height: 60 };
/** B's corner relative to A's: apart, near, touching and partly in line, on every side. */
const PLACES: Rect[] = [-400, -130, -120, -60, 0, 30, 100, 110, 400].flatMap((x) =>
  [-300, -90, -80, -30, 0, 20, 60, 70, 300].map((y) => ({ x, y, width: 120, height: 80 })),
);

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

function apart(a: Rect, b: Rect): boolean {
  return a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
}

function same(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Whether the step from `at` to `next` runs straight along `side`'s outward direction. */
function leaves(at: Point, next: Point, side: Side): boolean {
  const out = OUT[side];
  const dx = next.x - at.x;
  const dy = next.y - at.y;
  return dx * out.x + dy * out.y > 0 && dx * out.y === 0 && dy * out.x === 0;
}

function orthogonal(route: readonly Point[]): boolean {
  return route.every((point, index) => index === 0 || point.x === route[index - 1]!.x || point.y === route[index - 1]!.y);
}

function sound(from: Rect, to: Rect, a: Side, b: Side): string | undefined {
  const route = elbowRoute(from, to, { from: a, to: b });
  if (route === undefined) return "no route";
  const start = route[0]!;
  const end = route.at(-1)!;
  if (!same(start, anchorPoint(from, a)) || !same(end, anchorPoint(to, b))) return "off its anchors";
  if (!orthogonal(route)) return "not orthogonal";
  if (polylineCrosses(route, from) || polylineCrosses(route, to)) return "through a box";
  if (same(start, end)) return undefined;
  // Boxes that touch leave no room to step out between them.
  if (touching(from, to)) return undefined;
  if (!leaves(start, route[1]!, a)) return "leaves along its side";
  if (!leaves(end, route.at(-2)!, b)) return "enters along its side";
  return undefined;
}

function touching(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

describe("canvas: elbow routes by anchored side", () => {
  it.each(PAIRS)("%s to %s leaves straight out and crosses neither box, wherever the boxes sit", (a, b) => {
    const wrong = PLACES.filter((place) => apart(A, place)).flatMap((place) => {
      const fault = sound(A, place, a, b);
      return fault === undefined ? [] : [`${place.x},${place.y}: ${fault}`];
    });
    expect(wrong).toEqual([]);
  });

  it("holds for random boxes, from point anchors and in both directions", () => {
    const next = seeded(41);
    const wrong: string[] = [];
    let checked = 0;
    for (let trial = 0; trial < 20_000; trial += 1) {
      const random = (): Rect => ({ x: next() * 500, y: next() * 500, width: 1 + next() * 200, height: 1 + next() * 200 });
      const from = random();
      const to = random();
      if (!apart(from, to)) continue;
      checked += 1;
      const [a, b] = PAIRS[trial % PAIRS.length]!;
      const fault = sound(from, to, a, b);
      if (fault !== undefined) wrong.push(`${JSON.stringify({ from, to, a, b })}: ${fault}`);
      const t = 0.1 + next() * 0.8;
      const onSide = (side: Side): ConnectorAnchor => ({ n: { x: t, y: 0 }, s: { x: t, y: 1 }, w: { x: 0, y: t }, e: { x: 1, y: t } })[side];
      const slid = elbowRoute(from, to, { from: onSide(a), to: onSide(b) });
      if (slid === undefined || polylineCrosses(slid, from) || polylineCrosses(slid, to)) wrong.push(`${trial}: slid anchors`);
    }
    expect(checked).toBeGreaterThan(5_000);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("turns once between perpendicular sides that face each other's box", () => {
    expect(elbowRoute(A, { x: 300, y: 200, width: 100, height: 60 }, { from: "e", to: "n" })).toEqual([
      { x: 100, y: 30 },
      { x: 350, y: 30 },
      { x: 350, y: 200 },
    ]);
  });

  it("makes a U-turn past both boxes between equal sides", () => {
    expect(elbowRoute(A, { x: 300, y: 40, width: 100, height: 60 }, { from: "s", to: "s" })).toEqual([
      { x: 50, y: 60 },
      { x: 50, y: 124 },
      { x: 350, y: 124 },
      { x: 350, y: 100 },
    ]);
  });

  it("leaves room for an arrowhead before the first turn", () => {
    const route = elbowRoute(A, { x: 300, y: 40, width: 100, height: 60 }, { from: "s", to: "s" })!;
    expect(route[2]!.y - route[3]!.y).toBeGreaterThanOrEqual(ARROW_LENGTH_FACTOR * 4);
  });

  it("runs through the gap's middle between sides that face each other, whatever the longer axis", () => {
    expect(elbowRoute(A, { x: 400, y: 100, width: 100, height: 60 }, { from: "s", to: "n" })).toEqual([
      { x: 50, y: 60 },
      { x: 50, y: 80 },
      { x: 450, y: 80 },
      { x: 450, y: 100 },
    ]);
  });

  it("goes around both boxes between sides that face away", () => {
    const B = { x: 300, y: 0, width: 100, height: 60 };
    const route = elbowRoute(A, B, { from: "w", to: "e" })!;
    expect(route).toHaveLength(6);
    expect(route[2]!.y).toBe(route[3]!.y);
    expect([-24, 84]).toContain(route[2]!.y);
  });
});

describe("canvas: bending an anchored elbow", () => {
  const places = [
    { x: 300, y: 200, width: 100, height: 60 },
    { x: -300, y: 40, width: 100, height: 60 },
    { x: 20, y: 300, width: 100, height: 60 },
  ];

  it.each(PAIRS)("%s to %s moves one segment by exactly the bend along its axis", (a, b) => {
    for (const to of places) {
      const solve = (bend?: Point) =>
        connectorGeometry({ routing: "elbow", strokeWidth: 2, fromAnchor: a, toAnchor: b, ...(bend ? { bend } : {}) }, A, to)!;
      const plain = solve();
      const axis = plain.bendAxis!;
      const other = axis === "x" ? "y" : "x";
      const idle = solve({ x: 0, y: 0, [other]: 25 });
      expect(idle.route).toEqual(plain.route);
      const bent = solve({ x: 0, y: 0, [axis]: 7 });
      expect(bent.bendAxis).toBe(axis);
      expect(orthogonal(bent.route)).toBe(true);
      expect([bent.route[0], bent.route.at(-1)]).toEqual([plain.route[0], plain.route.at(-1)]);
      const lines = (route: readonly Point[]) =>
        route.slice(1).flatMap((point, index) => (point[axis] === route[index]![axis] && point[other] !== route[index]![other] ? [point[axis]] : []));
      const before = lines(plain.route);
      expect(lines(bent.route).some((line) => before.some((was) => Math.abs(line - was - 7) < 1e-9))).toBe(true);
    }
  });

  it("names no axis for a routing that does not bend along one", () => {
    const to = places[0]!;
    expect(connectorGeometry({ routing: "straight", strokeWidth: 2 }, A, to)!.bendAxis).toBeUndefined();
    expect(connectorGeometry({ routing: "curved", strokeWidth: 2 }, A, to)!.bendAxis).toBeUndefined();
  });
});

describe("canvas: elbows with no anchored side", () => {
  /** The route between facing edge midpoints, along the axis the boxes are further apart on. */
  function facing(from: Rect, to: Rect, bend: Point): Point[] {
    const cf = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const ct = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    const sepX = from.x + from.width <= to.x || to.x + to.width <= from.x;
    const sepY = from.y + from.height <= to.y || to.y + to.height <= from.y;
    if (sepX && (!sepY || Math.abs(ct.x - cf.x) >= Math.abs(ct.y - cf.y))) {
      const right = from.x + from.width <= to.x;
      const start = { x: right ? from.x + from.width : from.x, y: cf.y };
      const end = { x: right ? to.x : to.x + to.width, y: ct.y };
      const x = (start.x + end.x) / 2 + bend.x;
      return [start, { x, y: start.y }, { x, y: end.y }, end];
    }
    const down = from.y + from.height <= to.y;
    const start = { x: cf.x, y: down ? from.y + from.height : from.y };
    const end = { x: ct.x, y: down ? to.y : to.y + to.height };
    const y = (start.y + end.y) / 2 + bend.y;
    return [start, { x: start.x, y }, { x: end.x, y }, end];
  }

  it("runs between the facing edge midpoints, boxes and free points alike", () => {
    const next = seeded(7);
    let checked = 0;
    for (let trial = 0; trial < 5_000; trial += 1) {
      const random = (): Rect => {
        const free = next() < 0.3;
        return { x: next() * 500, y: next() * 500, width: free ? 0 : 1 + next() * 200, height: free ? 0 : 1 + next() * 200 };
      };
      const from = random();
      const to = random();
      if (!apart(from, to)) continue;
      checked += 1;
      const bend = { x: next() * 60 - 30, y: next() * 60 - 30 };
      const anchors: ConnectorAnchors = { bend };
      expect(elbowRoute(from, to, anchors)).toEqual(facing(from, to, bend));
    }
    expect(checked).toBeGreaterThan(1_000);
  });
});
