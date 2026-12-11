// @vitest-environment jsdom
// A connector end may be a point on the canvas instead of an element: it is drawn to that point,
// moves with a drag of the connector, and is copied with it.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import { type CanvasConnectorFields, type ConnectorPredicate, elbowAvoidRoute, freeEndBox, isFreeEnd } from "../src/connector";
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

function sessionOver(elements: readonly MemoryElement[], traits?: Parameters<typeof createCanvasSession<MemoryElement>>[0]["traits"]) {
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
    ...(traits ? { traits } : {}),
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

  it("moves both points of a connector that is free at each end, and nothing else", () => {
    const BOTH: MemoryElement = { ...LOOSE, fromId: "", fromPoint: { x: 200, y: 300 }, routing: "elbow" };
    const { document, session } = sessionOver([A, BOTH]);
    const route = session.connectorGeometry("c")!.route;
    expect(route[0]).toEqual({ x: 200, y: 300 });
    expect(route.at(-1)).toEqual({ x: 400, y: 50 });
    drag(session, [300, 175], [310, 195]);
    expect(document.get("c")?.fromPoint).toEqual({ x: 210, y: 320 });
    expect(document.get("c")?.toPoint).toEqual({ x: 410, y: 70 });
    expect(document.get("a")?.bounds).toEqual(A.bounds);
  });

  it("takes only finite points as free ends", () => {
    expect(isFreeEnd({ x: 1, y: 2 })).toBe(true);
    for (const value of [undefined, null, "a", { x: 1 }, { x: Number.NaN, y: 0 }, { x: 0, y: Infinity }]) {
      expect(isFreeEnd(value)).toBe(false);
    }
    expect(freeEndBox({ x: 3, y: 4 })).toEqual(box(3, 4, 0, 0));
  });

  it("leaves out a connector whose bound end is not copied", () => {
    const B: MemoryElement = { id: "b", order: "b", bounds: box(300, 0, 100, 100), kind: "rect" };
    const BOUND: MemoryElement = { ...LOOSE, toId: "b", toPoint: undefined };
    const payload = collectClipboard(["a"], [A, B, BOUND], () => [], { isConnector })!;
    expect(payload.elements.map((element) => element.id)).toEqual(["a"]);
  });

  it("leaves a corner along one of that corner's two sides when an elbow steps around a box", () => {
    const corners = { ne: { x: 100, y: 0 }, nw: { x: 0, y: 0 }, se: { x: 100, y: 100 }, sw: { x: 0, y: 100 } } as const;
    const to = box(600, 600, 100, 100);
    const wall = box(250, 250, 200, 200);
    for (const [anchor, corner] of Object.entries(corners)) {
      const route = elbowAvoidRoute(A.bounds, to, [wall], { from: anchor as keyof typeof corners })!;
      expect(route[0]).toEqual(corner);
      expect(route[1]!.x === corner.x || route[1]!.y === corner.y).toBe(true);
    }
  });

  it("draws nothing for an unknown connector or an end whose element is gone", () => {
    const B: MemoryElement = { id: "b", order: "b", bounds: box(300, 0, 100, 100), kind: "rect" };
    const BOUND: MemoryElement = { ...LOOSE, toId: "b", toPoint: undefined };
    const { document, session } = sessionOver([A, B, BOUND]);
    expect(session.connectorGeometry("missing")).toBeUndefined();
    expect(session.connectorGeometry("a")).toBeUndefined();
    expect(session.connectorGeometry("c")).toBeDefined();
    document.delete("b");
    expect(session.connectorGeometry("c")).toBeUndefined();
    const DANGLING: MemoryElement = { ...LOOSE, id: "d", order: "d", toId: "nowhere", toPoint: undefined };
    expect(sessionOver([A, DANGLING]).session.connectorGeometry("d")).toBeUndefined();
  });

  it("copies a connector that starts at a point and ends on a copied element", () => {
    const START: MemoryElement = { ...LOOSE, fromId: "", fromPoint: { x: -200, y: 50 }, toId: "a", toPoint: undefined };
    const payload = collectClipboard(["a"], [A, START], () => [], { isConnector })!;
    expect(payload.elements.map((element) => element.id)).toEqual(["a", "c"]);
  });

  it("leaves a locked end in place when the connector is dragged", () => {
    const B: MemoryElement = { id: "b", order: "b", bounds: box(300, 0, 100, 100), kind: "rect" };
    const BOUND: MemoryElement = { ...LOOSE, toId: "b", toPoint: undefined };
    const LOCKED_A: MemoryElement = { ...A, locked: true };
    const { document } = (() => {
      const made = sessionOver([LOCKED_A, B, BOUND], (element) => ({ locked: element.locked === true, editable: false, linkable: true }));
      drag(made.session, [200, 50], [220, 80]);
      return made;
    })();
    expect(document.get("a")?.bounds).toEqual(A.bounds);
    expect(document.get("b")?.bounds).toEqual(box(320, 30, 100, 100));
  });
});
