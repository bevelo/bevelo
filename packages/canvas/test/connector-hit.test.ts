// @vitest-environment jsdom
// Hit testing of connectors, through a real session over a memory document and a recording canvas.
//
// A connector paints in a box that has a margin of stroke widths around its route, and that margin is
// not the connector. What is pinned here: a press on the line hits the connector, a press in the margin
// hits the element behind it, a press just outside the line's hit slop hits nothing, and a connector
// whose endpoints give it no route is never hit. The pure test `connectorHit` is pinned on its own too.

import { describe, expect, it } from "vite-plus/test";
import { CONNECTOR_HIT_SLOP, connectorBounds, connectorHit, connectorRoute, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { Rect } from "../src/surface";
import { fakeCanvas, shapeOf } from "./support/recorder";

/** A box literal, for readability in expectations. */
function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/** The connector predicate, one definition for the session. */
const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";

/** A plain box element. */
function shape(id: string, bounds: Rect): MemoryElement {
  return { id, order: id, bounds, kind: "rect" };
}

/** A straight connector from one element to another, stored with the box its route implies. */
function connector(id: string, from: MemoryElement, to: MemoryElement, strokeWidth = 2): MemoryElement {
  const route = connectorRoute("straight", from.bounds, to.bounds);
  if (route === undefined) throw new Error("the fixture boxes must have a straight route");
  return {
    id,
    order: id,
    bounds: connectorBounds(route, strokeWidth),
    kind: "connector",
    fromId: from.id,
    toId: to.id,
    routing: "straight",
    arrow: "end",
    strokeWidth,
  };
}

/** A session over the elements, with the connector predicate and an identity camera, so screen is world. */
function hitSession(elements: readonly MemoryElement[]) {
  const document = memoryDocument<MemoryElement>({ elements });
  const { canvas } = fakeCanvas();
  return createCanvasSession<MemoryElement>({
    document,
    renderer: { draw() {} },
    canvas,
    camera: { scale: 1, offset: { x: 0, y: 0 } },
    newId: () => "unused",
    shape: shapeOf,
    isConnector,
  });
}

// Two boxes 100 units apart. The route runs (100,50) to (200,50), and the connector's box is
// x 88..212, y 38..62: twelve units of that box lie inside A and twelve inside B.
const A = shape("a", box(0, 0, 100, 100));
const B = shape("b", box(200, 0, 100, 100));
const LINK = connector("c", A, B);

describe("canvas: connector hit testing", () => {
  it("hits the connector on its line, above the element it runs out of", () => {
    const session = hitSession([A, B, LINK]);
    expect(session.engine.hitAt({ x: 150, y: 50 })).toBe("c");
  });

  it("hits the element, not the connector, ten units inside its edge where the connector's box reaches", () => {
    const session = hitSession([A, B, LINK]);
    // The connector is later in paint order, and its box covers this point. Its line does not.
    expect(session.engine.hitAt({ x: 90, y: 50 })).toBe("a");
    expect(session.engine.hitTargetAt({ x: 90, y: 50 })?.key).toBe("a");
  });

  it("reaches eight screen pixels either side of the line, at any zoom", () => {
    const session = hitSession([A, B, LINK]);
    expect(session.engine.hitAt({ x: 150, y: 50 + 8 })).toBe("c");
    expect(session.engine.hitAt({ x: 150, y: 50 + 10 })).toBeUndefined();
    session.engine.setCamera({ scale: 2, offset: { x: 0, y: 0 } });
    // At 2x, eight screen pixels are four world units; the screen point is the world point doubled.
    expect(session.engine.hitAt({ x: 300, y: 100 + 8 })).toBe("c");
    // The stroke is two screen pixels thick here, so the reach is 2 + 8.
    expect(session.engine.hitAt({ x: 300, y: 100 + 12 })).toBeUndefined();
  });

  it("reaches no further than its stroke past either end", () => {
    expect(connectorHit([{ x: 0, y: 0 }, { x: 100, y: 0 }], 2, { x: 103, y: 0 }, 8)).toBe(false);
    expect(connectorHit([{ x: 0, y: 0 }, { x: 100, y: 0 }], 2, { x: 100.5, y: 0 }, 8)).toBe(true);
    expect(connectorHit([{ x: 0, y: 0 }, { x: 100, y: 0 }], 2, { x: 99, y: 7 }, 8)).toBe(true);
  });

  it("hits the element beyond the connector's line, inside the same reach", () => {
    const session = hitSession([A, B, LINK]);
    // B starts at x 200, where the route ends; x 206 is six units off the end, past the slop.
    expect(session.engine.hitAt({ x: 206, y: 50 })).toBe("b");
  });

  it("hits nothing in the connector's box that is off its line and away from both elements", () => {
    const session = hitSession([LINK]);
    // The connector alone: its box covers y 38..62 at x 150, but the line is at y 50.
    expect(session.engine.hitAt({ x: 150, y: 58 })).toBeUndefined();
  });

  it("hits the connector within its slop of the line", () => {
    const session = hitSession([A, B, LINK]);
    // A stroke of 2 gives a half-width of 1; the slop adds CONNECTOR_HIT_SLOP on top of that.
    expect(session.engine.hitAt({ x: 150, y: 50 + 1 + CONNECTOR_HIT_SLOP })).toBe("c");
  });

  it("never hits a connector whose endpoints give it no route", () => {
    // D overlaps A, so no route joins them. The connector still carries a placeholder box, here over
    // (20, 20), which lies inside A and not inside D.
    const D = shape("d", box(50, 50, 100, 100));
    const stale = { ...connector("c", A, B), fromId: "a", toId: "d", bounds: box(18, 18, 4, 4) };
    const session = hitSession([A, D, stale]);
    expect(session.engine.hitAt({ x: 20, y: 20 })).toBe("a");
  });

  it("hits nothing when the connector's endpoint is missing", () => {
    const session = hitSession([A, connector("c", A, B)]);
    // B is not in the document, so the connector has no route; its box is still there.
    expect(session.engine.hitAt({ x: 150, y: 50 })).toBeUndefined();
  });
});

describe("canvas: connectorHit", () => {
  const route = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ];

  it("accepts a point on any segment of the route, within half the stroke plus the slop", () => {
    expect(connectorHit(route, 2, { x: 5, y: 0 })).toBe(true);
    expect(connectorHit(route, 2, { x: 10, y: 5 })).toBe(true);
    expect(connectorHit(route, 2, { x: 5, y: 1 + CONNECTOR_HIT_SLOP })).toBe(true);
  });

  it("rejects a point beyond the reach of every segment", () => {
    // Five and a half units from the first segment, on the side the second segment does not reach.
    expect(connectorHit(route, 2, { x: 5, y: -(1 + CONNECTOR_HIT_SLOP + 0.5) })).toBe(false);
    expect(connectorHit(route, 2, { x: 20, y: 20 })).toBe(false);
  });

  it("measures to the nearest end of a segment, not to its infinite line", () => {
    // The segment runs x 0..10 on y = 0. The point (30, 0) is on that line, but 20 units past its end.
    expect(connectorHit([{ x: 0, y: 0 }, { x: 10, y: 0 }], 2, { x: 30, y: 0 })).toBe(false);
  });

  it("hits a route that comes back past its start, along the whole line", () => {
    // Leaves (0, 0) heading left, then turns up and runs back to the right: everything after the
    // turn lies beyond the start along the first segment, and is still the line.
    const hook = [{ x: 0, y: 0 }, { x: -10, y: 0 }, { x: -10, y: -10 }, { x: 40, y: -10 }];
    expect(connectorHit(hook, 2, { x: 20, y: -10 })).toBe(true);
    expect(connectorHit(hook, 2, { x: -10, y: -5 })).toBe(true);
    // Past the start, nearest the first segment, the line still stops at its stroke.
    expect(connectorHit(hook, 2, { x: 3, y: 0 })).toBe(false);
    expect(connectorHit(hook, 2, { x: 0.5, y: 0 })).toBe(true);
  });

  it("hits a route that comes back past its end, along the whole line", () => {
    const hook = [{ x: 40, y: -10 }, { x: -10, y: -10 }, { x: -10, y: 0 }, { x: 0, y: 0 }];
    expect(connectorHit(hook, 2, { x: 20, y: -10 })).toBe(true);
    expect(connectorHit(hook, 2, { x: 3, y: 0 })).toBe(false);
  });

  it("treats a one-point route as a disc", () => {
    expect(connectorHit([{ x: 5, y: 5 }], 2, { x: 5, y: 5 + 1 + CONNECTOR_HIT_SLOP })).toBe(true);
    expect(connectorHit([{ x: 5, y: 5 }], 2, { x: 5, y: 5 + 1 + CONNECTOR_HIT_SLOP + 1 })).toBe(false);
  });

  it("is false for an empty route, an unusable stroke, or a non-finite point", () => {
    expect(connectorHit([], 2, { x: 0, y: 0 })).toBe(false);
    expect(connectorHit(route, 0, { x: 5, y: 0 })).toBe(false);
    expect(connectorHit(route, Number.NaN, { x: 5, y: 0 })).toBe(false);
    expect(connectorHit(route, 2, { x: Number.NaN, y: 0 })).toBe(false);
  });
});
