// @vitest-environment jsdom
// A connector end may be a point on the canvas instead of an element: it is drawn to that point,
// moves with a drag of the connector, and is copied with it.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import { type CanvasConnectorFields, type ConnectorPredicate } from "../src/connector";
import { collectClipboard, preparePaste } from "../src/clipboard";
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
const LOOSE: MemoryElement = {
  id: "c",
  order: "c",
  bounds: box(0, 0, 1, 1),
  kind: "connector",
  fromId: "a",
  toId: "",
  toPoint: { x: 400, y: 50 },
  routing: "straight",
  arrow: "end",
  strokeWidth: 2,
};

function sessionOver(elements: readonly MemoryElement[]) {
  const document = memoryDocument<MemoryElement>({ elements });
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
  return { document, session };
}

describe("canvas: connector free ends", () => {
  it("draws a free end exactly at its point", () => {
    const { session } = sessionOver([A, LOOSE]);
    const route = session.connectorGeometry("c")!.route;
    expect(route[0]).toEqual({ x: 100, y: 50 });
    expect(route.at(-1)).toEqual({ x: 400, y: 50 });
  });

  it("moves a free end and carries the attached element when the connector is dragged", () => {
    const { document, session } = sessionOver([A, LOOSE]);
    drag(session, [250, 50], [280, 90]);
    expect(document.get("a")?.bounds).toEqual(box(30, 40, 100, 100));
    expect(document.get("c")?.toPoint).toEqual({ x: 430, y: 90 });
  });

  it("copies a connector whose other end is free, and moves its point with the paste", () => {
    const payload = collectClipboard(["a"], [A, LOOSE], () => [], { isConnector })!;
    expect(payload.elements.map((element) => element.id)).toEqual(["a", "c"]);
    let next = 0;
    const pasted = preparePaste(payload, {
      newId: () => `n${(next += 1)}`,
      orders: (count) => Array.from({ length: count }, (_, index) => `o${index}`),
      dx: 50,
      dy: 50,
      references: { isConnector },
    });
    const copy = pasted.elements.find((element) => element.kind === "connector")!;
    expect(copy.fromId).toBe("n1");
    expect(copy.toPoint).toEqual({ x: 450, y: 100 });
  });
});
