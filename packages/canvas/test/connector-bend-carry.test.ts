// @vitest-environment jsdom
// A curved connector's bend moves its middle to a chosen point, and dragging a connector moves the two
// boxes it joins in its place.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import {
  connectorBounds,
  connectorExtent,
  connectorRoute,
  curvedControls,
  elbowRoute,
  type CanvasConnectorFields,
  type ConnectorPredicate,
} from "../src/connector";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { drag, fakeCanvas, shapeOf } from "./support/recorder";

function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";

const A: MemoryElement = { id: "a", order: "a", bounds: box(0, 0, 100, 100), kind: "rect" };
const B: MemoryElement = { id: "b", order: "b", bounds: box(400, 0, 100, 100), kind: "rect" };
const ANCHORS = { from: "e", to: "w" } as const;

function middleOf(controls: readonly [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }]) {
  const [p0, c1, c2, p3] = controls;
  return { x: (p0.x + 3 * c1.x + 3 * c2.x + p3.x) / 8, y: (p0.y + 3 * c1.y + 3 * c2.y + p3.y) / 8 };
}

describe("canvas: connector bend and carry", () => {
  it("moves a curve's middle by its bend and keeps its ends", () => {
    const plain = curvedControls(A.bounds, B.bounds, ANCHORS)!;
    const bent = curvedControls(A.bounds, B.bounds, { ...ANCHORS, bend: { x: 10, y: 80 } })!;
    expect(bent[0]).toEqual(plain[0]);
    expect(bent[3]).toEqual(plain[3]);
    const before = middleOf(plain);
    const after = middleOf(bent);
    expect(after.x - before.x).toBeCloseTo(10);
    expect(after.y - before.y).toBeCloseTo(80);
  });

  it("moves an elbow's middle segment across by its bend", () => {
    const lower: Rect = box(400, 200, 100, 100);
    expect(elbowRoute(A.bounds, lower)!.map((point) => point.x)).toEqual([100, 250, 250, 400]);
    // Only the part across the middle segment counts: a horizontal route moves it by `x`.
    const stepped = elbowRoute(A.bounds, lower, { bend: { x: -50, y: 999 } })!;
    expect(stepped).toEqual([
      { x: 100, y: 50 },
      { x: 200, y: 50 },
      { x: 200, y: 250 },
      { x: 400, y: 250 },
    ]);
  });

  it("drags the boxes a connector joins when the connector is dragged", () => {
    const connector: MemoryElement = {
      id: "c",
      order: "c",
      bounds: connectorBounds(connectorExtent("straight", A.bounds, B.bounds, ANCHORS) ?? [], 2),
      kind: "connector",
      fromId: "a",
      toId: "b",
      routing: "straight",
      arrow: "end",
      strokeWidth: 2,
      fromAnchor: "e",
      toAnchor: "w",
    };
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector] });
    const { canvas } = fakeCanvas();
    const session = createCanvasSession<MemoryElement>({
      document,
      renderer: { draw() {} },
      canvas,
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      newId: () => "unused",
      shape: shapeOf,
      isConnector,
    });
    const route = connectorRoute("straight", A.bounds, B.bounds, ANCHORS)!;
    const middle = { x: (route[0]!.x + route[1]!.x) / 2, y: (route[0]!.y + route[1]!.y) / 2 };
    drag(session, [middle.x, middle.y], [middle.x + 30, middle.y + 40]);
    expect(document.get("a")?.bounds).toEqual(box(30, 40, 100, 100));
    expect(document.get("b")?.bounds).toEqual(box(430, 40, 100, 100));
  });
});
