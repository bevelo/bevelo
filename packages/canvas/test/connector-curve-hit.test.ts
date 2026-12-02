// @vitest-environment jsdom
// Hit testing of a curved, anchored connector through a real session over a memory document. The session
// reads the connector's route with its anchors, so a press on the curve hits the connector, and a press in the
// connector's box away from the curve does not. The pure geometry is pinned in connector-curve.test.ts.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import {
  connectorBounds,
  connectorExtent,
  connectorRoute,
  type CanvasConnectorFields,
  type ConnectorPredicate,
} from "../src/connector";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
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

const A = shape("a", box(0, 0, 100, 100));
const B = shape("b", box(300, 200, 100, 100));
const ANCHORS = { from: "e", to: "n" } as const;

/** A curved connector from A's east edge to B's north edge, stored with the box its curve implies. */
const CURVE: MemoryElement = {
  id: "c",
  order: "c",
  bounds: connectorBounds(connectorExtent("curved", A.bounds, B.bounds, ANCHORS) ?? [], 2),
  kind: "connector",
  fromId: "a",
  toId: "b",
  routing: "curved",
  arrow: "end",
  strokeWidth: 2,
  fromAnchor: "e",
  toAnchor: "n",
};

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

describe("canvas: curved connector hit testing, through a session", () => {
  it("hits the curved connector on its curve, above the elements it leaves and enters", () => {
    const route = connectorRoute("curved", A.bounds, B.bounds, ANCHORS);
    expect(route).toBeDefined();
    const middle = route?.[Math.floor((route?.length ?? 0) / 2)];
    expect(middle).toBeDefined();
    if (middle === undefined) return;
    const session = hitSession([A, B, CURVE]);
    expect(session.engine.hitAt(middle)).toBe("c");
  });

  it("does not hit the connector in its box's margin, away from the curve", () => {
    // The top-right corner of the stored box: inside the box, outside both elements, and far from the curve.
    const stored = CURVE.bounds;
    const corner = { x: stored.x + stored.width - 1, y: stored.y + 1 };
    const session = hitSession([A, B, CURVE]);
    expect(session.engine.hitAt(corner)).toBeUndefined();
  });
});
