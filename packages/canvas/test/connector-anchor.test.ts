// @vitest-environment node
// Connector anchors: where a connector end attaches on its box, what the routes do with one, and what the
// follower stores when an anchor changes. Pure geometry plus a memory document; no DOM and no session.
//
// What is pinned: a name is one point on its box and moves with the box; an unset, unknown or non-finite
// anchor is the same as no anchor at all; an anchored elbow keeps every segment axis-parallel and starts
// and ends on its anchors; a route or extent is never NaN; and the follower stores the new bounds once when
// an anchor changes and not again for the same value. The random cases use a fixed seed.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Point, Rect } from "@ui-kit/core";
import {
  anchorPoint,
  connectorBounds,
  connectorExtent,
  connectorRoute,
  elbowRoute,
  exitPoint,
  straightRoute,
} from "../src/connector";
import type { CanvasConnectorFields, ConnectorAnchor, ConnectorAnchors, ConnectorPredicate } from "../src/connector";
import { followConnectors } from "../src/connector-follow";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";

afterEach(() => {
  vi.restoreAllMocks();
});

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

/** A box with a positive size, placed inside a square of side `span` around the origin. */
function randomBox(next: () => number, span: number): Rect {
  return {
    x: (next() - 0.5) * span,
    y: (next() - 0.5) * span,
    width: 1 + (next() * span) / 4,
    height: 1 + (next() * span) / 4,
  };
}

/** A random anchor: unset, a name, or a normalised point, chosen by the generator. */
function randomAnchor(next: () => number): ConnectorAnchor | undefined {
  const names = ["centre", "nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
  const pick = next();
  if (pick < 0.15) return undefined;
  if (pick < 0.6) return names[Math.floor(next() * names.length)] ?? "centre";
  return { x: next() * 1.4 - 0.2, y: next() * 1.4 - 0.2 };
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

/** Whether every coordinate of every point is finite. */
function allFinite(points: readonly Point[]): boolean {
  return points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
}

describe("canvas: anchorPoint", () => {
  // A box at (10, 20), 100 wide and 50 tall: its corners are x 10 and 110, y 20 and 70.
  const BOX = box(10, 20, 100, 50);

  it("places the nine names on the box's corners, edge midpoints and centre", () => {
    expect(anchorPoint(BOX, "nw")).toEqual({ x: 10, y: 20 });
    expect(anchorPoint(BOX, "n")).toEqual({ x: 60, y: 20 });
    expect(anchorPoint(BOX, "ne")).toEqual({ x: 110, y: 20 });
    expect(anchorPoint(BOX, "e")).toEqual({ x: 110, y: 45 });
    expect(anchorPoint(BOX, "se")).toEqual({ x: 110, y: 70 });
    expect(anchorPoint(BOX, "s")).toEqual({ x: 60, y: 70 });
    expect(anchorPoint(BOX, "sw")).toEqual({ x: 10, y: 70 });
    expect(anchorPoint(BOX, "w")).toEqual({ x: 10, y: 45 });
    expect(anchorPoint(BOX, "centre")).toEqual({ x: 60, y: 45 });
  });

  it("places a normalised point inside the box, with 0 at the top-left and 1 at the bottom-right", () => {
    expect(anchorPoint(BOX, { x: 0.25, y: 0.5 })).toEqual({ x: 35, y: 45 });
    expect(anchorPoint(BOX, { x: 0, y: 0 })).toEqual({ x: 10, y: 20 });
    expect(anchorPoint(BOX, { x: 1, y: 1 })).toEqual({ x: 110, y: 70 });
  });

  it("clamps a normalised point that lies past an edge back onto the box", () => {
    expect(anchorPoint(BOX, { x: 2, y: -1 })).toEqual({ x: 110, y: 20 });
  });

  it.each([
    ["an infinite coordinate", { x: Number.POSITIVE_INFINITY, y: 0 }],
    ["a NaN coordinate", { x: 0, y: Number.NaN }],
    ["an unknown name", "banana"],
  ] as const)("answers the centre for %s, which is always on the box", (_label, anchor) => {
    expect(anchorPoint(BOX, anchor as ConnectorAnchor)).toEqual({ x: 60, y: 45 });
  });

  it("places every named point on the box's own boundary or centre, for random boxes", () => {
    const next = seeded(11);
    for (let index = 0; index < 100; index += 1) {
      const target = randomBox(next, 500);
      for (const name of ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const) {
        const point = anchorPoint(target, name);
        const onX = Math.abs(point.x - target.x) < 1e-9 || Math.abs(point.x - (target.x + target.width)) < 1e-9;
        const onY = Math.abs(point.y - target.y) < 1e-9 || Math.abs(point.y - (target.y + target.height)) < 1e-9;
        expect(onX || onY).toBe(true);
      }
    }
  });
});

describe("canvas: exitPoint with an anchor", () => {
  const A = box(0, 0, 100, 100);

  it("answers the anchor and does not read the direction when the anchor is usable", () => {
    expect(exitPoint(A, { x: 1000, y: 0 }, "n")).toEqual({ x: 50, y: 0 });
    expect(exitPoint(A, { x: -1000, y: 999 }, "n")).toEqual({ x: 50, y: 0 });
  });

  it.each([
    ["no anchor", undefined],
    ["an unknown name", "banana"],
    ["a NaN object", { x: Number.NaN, y: 0 }],
  ] as const)("answers the same point as with no anchor, for %s", (_label, anchor) => {
    const toward = { x: 300, y: 40 };
    expect(exitPoint(A, toward, anchor as ConnectorAnchor | undefined)).toEqual(exitPoint(A, toward));
  });
});

describe("canvas: straight and elbow routes with anchors", () => {
  const A = box(0, 0, 100, 100);
  const B = box(300, 0, 100, 100);

  it("an empty anchors object is the same straight route as none", () => {
    expect(straightRoute(A, B, {})).toEqual(straightRoute(A, B));
  });

  it("an empty anchors object is the same elbow route as none, for random separated boxes", () => {
    const next = seeded(3);
    let compared = 0;
    for (let index = 0; index < 200; index += 1) {
      const from = randomBox(next, 400);
      const to = randomBox(next, 400);
      const plain = elbowRoute(from, to);
      if (plain === undefined) continue;
      compared += 1;
      expect(elbowRoute(from, to, {})).toEqual(plain);
    }
    expect(compared).toBeGreaterThan(50);
  });

  it("a straight route starts on its anchored end and leaves the other end where the centre line exits", () => {
    const route = straightRoute(A, B, { from: "e" });
    expect(route).toEqual([
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ]);
  });

  it("an elbow route starts and ends on its anchors, with the exact orthogonal path", () => {
    const C = box(300, 200, 100, 100);
    // Separated on both axes, the horizontal centre distance (300) beats the vertical (200): horizontal.
    const route = elbowRoute(A, C, { from: "se", to: "nw" });
    expect(route).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 200 },
      { x: 300, y: 200 },
    ]);
  });

  it("an elbow route with its anchors on the vertical axis is the exact orthogonal path", () => {
    const D = box(0, 300, 100, 100);
    const route = elbowRoute(A, D, { from: "e", to: "w" });
    expect(route).toEqual([
      { x: 100, y: 50 },
      { x: 100, y: 200 },
      { x: 0, y: 200 },
      { x: 0, y: 350 },
    ]);
  });

  it("anchors do not change which axis an elbow runs along, only where its ends sit", () => {
    const C = box(300, 200, 100, 100);
    const route = elbowRoute(A, C, { from: "n", to: "n" });
    expect(route).toBeDefined();
    const points = route ?? [];
    // Horizontal: the first and the last segment both run along x, so their ends share a y.
    expect(points[0]?.y).toBe(points[1]?.y);
    expect(points[points.length - 2]?.y).toBe(points[points.length - 1]?.y);
    expect(axisParallel(points)).toBe(true);
  });

  it("answers a zero-length straight route, not NaN, when the two anchors coincide", () => {
    const touching = box(100, 0, 100, 100);
    const route = straightRoute(A, touching, { from: "e", to: "w" });
    expect(route).toEqual([
      { x: 100, y: 50 },
      { x: 100, y: 50 },
    ]);
  });

  it("answers a two-point elbow route, not NaN, when the two anchors coincide", () => {
    const touching = box(100, 0, 100, 100);
    const route = elbowRoute(A, touching, { from: "e", to: "w" });
    expect(route).toEqual([
      { x: 100, y: 50 },
      { x: 100, y: 50 },
    ]);
  });

  it("answers finite points for zero-size boxes with centre anchors", () => {
    const point = box(0, 0, 0, 0);
    const other = box(10, 0, 0, 0);
    const route = straightRoute(point, other, { from: "centre", to: "centre" });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
  });

  it("random separated boxes with random anchors: every elbow is axis-parallel, finite, and starts on its anchor", () => {
    const next = seeded(29);
    let checked = 0;
    for (let index = 0; index < 400; index += 1) {
      const from = randomBox(next, 1000);
      const to = randomBox(next, 1000);
      const anchors: ConnectorAnchors = { from: randomAnchor(next), to: randomAnchor(next) };
      const route = elbowRoute(from, to, anchors);
      if (route === undefined) continue;
      checked += 1;
      expect(allFinite(route)).toBe(true);
      expect(axisParallel(route)).toBe(true);
      if (anchors.from !== undefined) {
        const start = route[0];
        const expected = anchorPoint(from, anchors.from);
        expect(start?.x).toBeCloseTo(expected.x, 9);
        expect(start?.y).toBeCloseTo(expected.y, 9);
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe("canvas: anchors that are unusable are unset", () => {
  const A = box(0, 0, 100, 100);
  const B = box(300, 0, 100, 100);

  it.each(["straight", "elbow"] as const)("a non-finite anchor leaves its end to the %s routing", (routing) => {
    const bad: ConnectorAnchors = { from: { x: Number.NaN, y: 0 }, to: "banana" as ConnectorAnchor };
    expect(connectorRoute(routing, A, B, bad)).toEqual(connectorRoute(routing, A, B));
  });

  it("a stored null anchor leaves its end to the routing, not a throw", () => {
    // `document.set` accepts `unknown` and stored data crosses as JSON, so `null` is a real stored value.
    const bad = { from: null } as unknown as ConnectorAnchors;
    expect(() => connectorRoute("straight", A, B, bad)).not.toThrow();
    expect(connectorRoute("straight", A, B, bad)).toEqual(connectorRoute("straight", A, B));
    expect(connectorRoute("elbow", A, B, bad)).toEqual(connectorRoute("elbow", A, B));
  });

  it("anchorPoint answers the centre for a stored null anchor", () => {
    expect(anchorPoint(A, null as unknown as ConnectorAnchor)).toEqual({ x: 50, y: 50 });
  });
});

describe("canvas: connectorExtent with anchors", () => {
  const A = box(0, 0, 100, 100);
  const B = box(300, 200, 100, 100);

  it("is the route itself for straight and elbow connectors", () => {
    expect(connectorExtent("straight", A, B)).toEqual(connectorRoute("straight", A, B));
    expect(connectorExtent("elbow", A, B, { from: "se" })).toEqual(connectorRoute("elbow", A, B, { from: "se" }));
  });

  it("is undefined when the points span more than the largest finite number, for every routing", () => {
    const far = box(-1.7e308, 0, 1, 1);
    const near = box(1.7e308, 0, 1, 1);
    expect(connectorExtent("straight", far, near)).toBeUndefined();
    expect(connectorExtent("elbow", far, near)).toBeUndefined();
    expect(connectorExtent("curved", far, near)).toBeUndefined();
  });
});

describe("canvas: connector follow, with anchors", () => {
  const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
    element.kind === "connector";

  /** A plain element of the host's, with a box. */
  function shape(id: string, bounds: Rect): MemoryElement {
    return { id, order: id, bounds, kind: "rect" };
  }

  /** A connector whose stored bounds start as a stale box, which the follower replaces on attach. */
  function connector(overrides: Partial<CanvasConnectorFields> = {}): MemoryElement {
    return {
      id: "c",
      order: "c",
      bounds: box(0, 0, 1, 1),
      kind: "connector",
      fromId: "a",
      toId: "b",
      routing: "straight",
      arrow: "end",
      strokeWidth: 2,
      ...overrides,
    };
  }

  /** The bounds a connector between two boxes must store, for the given routing and anchors. */
  function expectedBounds(routing: "straight" | "elbow" | "curved", from: Rect, to: Rect, anchors: ConnectorAnchors): Rect {
    const extent = connectorExtent(routing, from, to, anchors);
    if (extent === undefined) throw new Error("the fixture must have an extent");
    return connectorBounds(extent, 2);
  }

  const A = shape("a", box(0, 0, 100, 100));
  const B = shape("b", box(300, 200, 100, 100));

  it("attaches the bounds to the anchors, and writes them once when an anchor changes", () => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector()] });
    followConnectors({ document, isConnector });
    const set = vi.spyOn(document, "set");

    document.set("c", "fromAnchor", "n");

    const boundsWrites = set.mock.calls.filter((call) => call[1] === "bounds");
    expect(boundsWrites).toHaveLength(1);
    expect(document.get("c")?.bounds).toEqual(expectedBounds("straight", A.bounds, B.bounds, { from: "n" }));
  });

  it("writes nothing when the anchor is set to the value it already has", () => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector({ fromAnchor: "n" })] });
    followConnectors({ document, isConnector });
    const set = vi.spyOn(document, "set");

    document.set("c", "fromAnchor", "n");

    expect(set.mock.calls.filter((call) => call[1] === "bounds")).toHaveLength(0);
  });

  it("follows a moved endpoint through its anchor, so the bounds track the box", () => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector({ fromAnchor: "se", toAnchor: "nw" })] });
    followConnectors({ document, isConnector });

    const moved = box(50, 0, 100, 100);
    document.set("a", "bounds", moved);

    expect(document.get("c")?.bounds).toEqual(
      expectedBounds("straight", moved, B.bounds, { from: "se", to: "nw" }),
    );
  });

  it.each(["straight", "elbow"] as const)(
    "keeps the stale bounds of a %s connector whose placeholder cannot be stored, and writes nothing",
    (routing) => {
      const far = shape("a", box(-1.7e308, 0, 1, 1));
      const near = shape("b", box(1.7e308, 0, 1, 1));
      const document = memoryDocument<MemoryElement>({ elements: [far, near, connector({ routing })] });
      const set = vi.spyOn(document, "set");
      followConnectors({ document, isConnector });

      expect(document.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
      expect(set.mock.calls.filter((call) => call[1] === "bounds")).toHaveLength(0);
    },
  );
});
