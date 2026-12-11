// The connector tool, driven through a real session over a memory document and a recording canvas.
//
// The tool's contract is a drag between two linkable elements. What is pinned here: a drag that
// lands on two separated, linkable elements makes one connector, joined from the first to the
// second, stored with the box its straight route implies, and selected. Every refusal makes nothing,
// and the session refuses a connector whose element disagrees with the intent or with the host's own
// predicate. The connector is also followed once it exists, so the tool and the follower agree.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { connectorBounds, connectorRoute, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { CONNECTOR_STROKE_WIDTH } from "../src/tools/connector";
import { createCanvasSession } from "../src/session";
import type { CanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import type { ToolIntent } from "../src/tool";
import { box, drag, fakeCanvas, pointer, shapeOf, SURFACE } from "./support/recorder";
import type { Recorded } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** The connector predicate, one definition for the session and the follower alike. */
const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";

/** The host's shape builder: a connector intent becomes a connector element, anything else the default shape. */
function connectorShape(intent: ToolIntent, id: string, order: string): MemoryElement {
  if (intent.kind !== "connector") return shapeOf(intent, id, order);
  return {
    id,
    order,
    bounds: intent.bounds,
    kind: "connector",
    fromId: intent.fromId,
    toId: intent.toId,
    routing: intent.routing,
    arrow: intent.arrow,
    strokeWidth: intent.strokeWidth,
  };
}

/** A session with the connector predicate and every element linkable except those of kind "label". */
function connectorSession(
  elements: readonly MemoryElement[],
  options: { readonly shape?: (intent: ToolIntent, id: string, order: string) => MemoryElement } = {},
): { session: CanvasSession<MemoryElement>; document: MemoryDocument<MemoryElement>; calls: Recorded[] } {
  const document = memoryDocument<MemoryElement>({ elements });
  const { canvas, calls } = fakeCanvas();
  let counter = 0;
  const session = createCanvasSession<MemoryElement>({
    document,
    renderer: { draw() {} },
    canvas,
    newId: () => {
      counter += 1;
      return `k${counter}`;
    },
    shape: options.shape ?? connectorShape,
    traits: (element) => ({ locked: false, editable: false, linkable: element.kind !== "label" }),
    isConnector,
  });
  return { session, document, calls };
}

/** Two separated rect boxes, the usual endpoints. */
const A: MemoryElement = { id: "a", order: "a", bounds: box(0, 0, 10, 10), kind: "rect" };
const B: MemoryElement = { id: "b", order: "b", bounds: box(30, 0, 10, 10), kind: "rect" };

/** A key event with no modifiers. */
function key(name: string): { key: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean } {
  return { key: name, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
}

describe("canvas: connector tool, creation", () => {
  it("a drag from one element to another makes a connector from the first to the second", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    const made = document.get("k1");
    expect(made?.kind).toBe("connector");
    expect(made?.fromId).toBe("a");
    expect(made?.toId).toBe("b");
    expect(made?.routing).toBe("straight");
    expect(made?.arrow).toBe("end");
    expect(made?.strokeWidth).toBe(CONNECTOR_STROKE_WIDTH);
  });

  it("stores the box the straight route implies, so the engine culls and hits the line where it is drawn", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    const route = connectorRoute("straight", A.bounds, B.bounds);
    expect(document.get("k1")?.bounds).toEqual(connectorBounds(route ?? [], CONNECTOR_STROKE_WIDTH));
  });

  it("selects the new connector at once", () => {
    const { session } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    expect(session.selection.ids()).toEqual(["k1"]);
  });

  it("stays active after creating, so several connectors can be drawn in a row", () => {
    // The second pair sits well below the first connector, whose box reaches 12 units past its route.
    const C: MemoryElement = { id: "c", order: "c", bounds: box(0, 100, 10, 10), kind: "rect" };
    const D: MemoryElement = { id: "d", order: "d", bounds: box(30, 100, 10, 10), kind: "rect" };
    const { session, document } = connectorSession([A, B, C, D]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    drag(session, [5, 105], [35, 105]);
    expect(session.tools.current()).toBe("connector");
    expect(document.get("k1")?.fromId).toBe("a");
    expect(document.get("k2")?.fromId).toBe("c");
  });

  it("is bound to the c shortcut, which switches to it", () => {
    const { session } = connectorSession([A, B]);
    expect(session.keyDown(key("c"))).toBe(true);
    expect(session.tools.current()).toBe("connector");
  });

  it("the preview shows the line from the source's boundary to the pointer while dragging", () => {
    const { session, calls } = connectorSession([A, B]);
    session.tools.use("connector");
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("move", pointer(20, 5), SURFACE);
    session.engine.paint();
    const moves = calls.filter((entry) => entry.call === "moveTo");
    const lines = calls.filter((entry) => entry.call === "lineTo");
    // The source's right edge is x = 10; the pointer is at x = 20.
    expect(moves.some((entry) => entry.args[0] === 10 && entry.args[1] === 5)).toBe(true);
    expect(lines.some((entry) => entry.args[0] === 20 && entry.args[1] === 5)).toBe(true);
  });
});

describe("canvas: connector tool, refusals make nothing", () => {
  it("does not create a connector when the release lands on the same element", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [6, 6]);
    expect(document.ids()).toEqual(["a", "b"]);
  });

  it("does not create a connector between two boxes that overlap", () => {
    // The press at (2,2) is in A alone; the release at (12,12) is in the overlapping box alone.
    const overlapping: MemoryElement = { id: "c", order: "c", bounds: box(5, 5, 10, 10), kind: "rect" };
    const { session, document } = connectorSession([A, overlapping]);
    session.tools.use("connector");
    drag(session, [2, 2], [12, 12]);
    expect(document.ids()).toEqual(["a", "c"]);
  });

  it("does not create a connector when the release lands on empty canvas", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [200, 200]);
    expect(document.ids()).toEqual(["a", "b"]);
  });

  it("does not start a gesture on an element the session says is not linkable", () => {
    const label: MemoryElement = { id: "label", order: "label", bounds: box(0, 0, 10, 10), kind: "label" };
    const { session, document } = connectorSession([label, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    // ids() is ordered by `order`, and "b" sorts before "label".
    expect(document.ids()).toEqual(["b", "label"]);
  });

  it("never starts a gesture on a connector, which is never an endpoint", () => {
    // A connector between two far-away boxes; its line runs through the press point at (150, 5).
    const far: MemoryElement[] = [
      { id: "p", order: "p", bounds: box(100, 0, 10, 10), kind: "rect" },
      { id: "q", order: "q", bounds: box(200, 0, 10, 10), kind: "rect" },
    ];
    const existing: MemoryElement = {
      id: "conn",
      order: "z",
      bounds: connectorBounds([{ x: 105, y: 5 }, { x: 205, y: 5 }], 2),
      kind: "connector",
      fromId: "p",
      toId: "q",
      routing: "straight",
      arrow: "end",
      strokeWidth: 2,
    };
    const { session, document } = connectorSession([...far, existing, B]);
    session.tools.use("connector");
    // Press on the connector itself (its route is in the way), release on B.
    drag(session, [150, 5], [35, 5]);
    expect(document.ids().filter((id) => id.startsWith("k"))).toEqual([]);
  });

  it("does nothing for a press on a button other than the primary one", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5], { button: 2 });
    expect(document.ids()).toEqual(["a", "b"]);
  });

  it("Escape cancels a gesture in progress, and a release after it creates nothing", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("move", pointer(20, 5), SURFACE);
    expect(session.keyDown(key("Escape"))).toBe(true);
    session.pointer("up", pointer(35, 5), SURFACE);
    expect(document.ids()).toEqual(["a", "b"]);
  });

  it("with no gesture to cancel, Escape does not report that anything changed", () => {
    const { session } = connectorSession([A, B]);
    session.tools.use("connector");
    expect(session.keyDown(key("Escape"))).toBe(false);
  });
});

describe("canvas: connector tool, the session's create contract", () => {
  it("refuses a connector whose element differs from the intent's fields", () => {
    const shape = (intent: ToolIntent, id: string, order: string): MemoryElement => {
      const element = connectorShape(intent, id, order);
      // The host returns a different stroke width than the intent names.
      return intent.kind === "connector" ? { ...element, strokeWidth: intent.strokeWidth + 1 } : element;
    };
    const { session, document } = connectorSession([A, B], { shape });
    session.tools.use("connector");
    expect(() => drag(session, [5, 5], [35, 5])).toThrow(/connector fields/);
    expect(document.ids()).toEqual(["a", "b"]);
  });

  it("refuses a connector the host's own predicate does not accept", () => {
    const shape = (intent: ToolIntent, id: string, order: string): MemoryElement => {
      const element = connectorShape(intent, id, order);
      // The host forgets to mark the element as a connector.
      return { ...element, kind: "rect" };
    };
    const { session } = connectorSession([A, B], { shape });
    session.tools.use("connector");
    expect(() => drag(session, [5, 5], [35, 5])).toThrow(/isConnector/);
  });
});

describe("canvas: connector tool, following the created connector", () => {
  it("a connector the tool made follows an endpoint move in the session's view, with no connector write", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    const set = vi.spyOn(document, "set");
    document.set("b", "y", 60);
    const route = connectorRoute("straight", A.bounds, box(30, 60, 10, 10));
    expect(session.document.get("k1")?.bounds).toEqual(connectorBounds(route ?? [], CONNECTOR_STROKE_WIDTH));
    expect(set.mock.calls.filter((call) => call[0] === "k1")).toEqual([]);
  });
});

describe("canvas: connector tool, a drag preview", () => {
  it("a connector follows an endpoint while it is dragged, before anything is written", () => {
    const { session, document } = connectorSession([A, B]);
    session.tools.use("connector");
    drag(session, [5, 5], [35, 5]);
    session.tools.use("select");
    const set = vi.spyOn(document, "set");
    // Press inside b, clear of the connector's line, and drag it down by 60; release comes later.
    session.pointer("down", pointer(38, 9), SURFACE);
    session.pointer("move", pointer(38, 69), SURFACE);
    expect(session.selection.ids()).toEqual(["b"]);
    const moved = box(30, 60, 10, 10);
    const route = connectorRoute("straight", A.bounds, moved);
    expect(session.document.get("k1")?.bounds).toEqual(connectorBounds(route ?? [], CONNECTOR_STROKE_WIDTH));
    expect(set).not.toHaveBeenCalled();
    session.pointer("up", pointer(38, 69), SURFACE);
    // The release writes b's y, and nothing for the connector.
    expect(set.mock.calls).toEqual([["b", "y", 60]]);
  });
});
