// @vitest-environment node
// The connector follower, driven over the memory document: no DOM, no session, only the document
// and the change stream it reports.
//
// What is pinned is the follower's contract with a host. A connector's stored bounds equal the box
// its route implies, whenever its endpoints are in the document. A write happens only when a field
// of that box changed, so a settled document is quiet. A removed endpoint takes its connectors with
// it, and a missing endpoint that has not arrived yet does not. The deferred cases model a remote
// replica: a write to an endpoint is queued and lands on flush, possibly alongside another write.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { connectorBounds, connectorRoute, straightRoute, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { followConnectors } from "../src/connector-follow";
import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import type { Rect } from "@ui-kit/core";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A box literal, for readability in expectations. */
function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

/** The connector predicate a host would write: one definition, used wherever it is needed. */
const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";

/** A plain element of the host's, with a box. */
function shape(id: string, bounds: Rect): MemoryElement {
  return { id, order: id, bounds, kind: "rect" };
}

/** A connector between two ids. Its bounds start as a placeholder the follower replaces on attach. */
function connector(id: string, fromId: string, toId: string, overrides: Partial<CanvasConnectorFields> = {}): MemoryElement {
  return {
    id,
    order: id,
    bounds: box(0, 0, 1, 1),
    kind: "connector",
    fromId,
    toId,
    routing: "straight",
    arrow: "end",
    strokeWidth: 2,
    ...overrides,
  };
}

/** The bounds a straight connector between two boxes must store. */
function expectedStraight(from: Rect, to: Rect, strokeWidth = 2): Rect {
  const route = straightRoute(from, to);
  if (route === undefined) throw new Error("the fixture boxes must have a straight route");
  return connectorBounds(route, strokeWidth);
}

/** Starts the follower over a document, and returns the document and the stop function. */
function follow(elements: readonly MemoryElement[], deferred = false): { document: MemoryDocument<MemoryElement>; stop: () => void } {
  const document = memoryDocument<MemoryElement>({ elements, deferred });
  const stop = followConnectors({ document, isConnector });
  return { document, stop };
}

const A = shape("a", box(0, 0, 10, 10));
const B = shape("b", box(30, 0, 10, 10));

describe("canvas: connector follow, attach", () => {
  it("brings a connector's stale bounds up to its route when it is attached", () => {
    const { document } = follow([A, B, connector("c", "a", "b")]);
    expect(document.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
  });

  it("writes each connector's bounds once while attaching, and never again for its own write", () => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c1", "a", "b"), connector("c2", "b", "a")] });
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    const boundsWrites = set.mock.calls.filter(([, field]) => field === "bounds");
    expect(boundsWrites.map(([id]) => id).sort()).toEqual(["c1", "c2"]);
  });

  it("leaves the document quiet when every connector already has the right bounds", () => {
    const right = expectedStraight(A.bounds, B.bounds);
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c", "a", "b")] });
    document.set("c", "bounds", right);
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    expect(set).not.toHaveBeenCalled();
  });
});

describe("canvas: connector follow, endpoint moves", () => {
  it("recomputes a connector's bounds when an endpoint moves", () => {
    const { document } = follow([A, B, connector("c", "a", "b")]);
    const moved = box(0, 60, 10, 10);
    document.set("a", "bounds", moved);
    expect(document.get("c")?.bounds).toEqual(expectedStraight(moved, B.bounds));
  });

  it("writes the connector once for one endpoint move, field by field", () => {
    const { document } = follow([A, B, connector("c1", "a", "b"), connector("c2", "a", "b")]);
    const set = vi.spyOn(document, "set");
    document.set("a", "bounds", box(0, 60, 10, 10));
    expect(set.mock.calls.filter(([id, field]) => id === "c1" && field === "bounds")).toHaveLength(1);
    expect(set.mock.calls.filter(([id, field]) => id === "c2" && field === "bounds")).toHaveLength(1);
  });

  it("writes nothing when an endpoint changes but the connector's box does not", () => {
    const { document } = follow([A, B, connector("c", "a", "b")]);
    const set = vi.spyOn(document, "set");
    // A copy of the same box: the memory document reports a change, the follower sees no new numbers.
    document.set("a", "bounds", { ...A.bounds });
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0]?.[0]).toBe("a");
  });
});

describe("canvas: connector follow, removal", () => {
  it("removes every connector that names an endpoint when that endpoint is deleted", () => {
    const { document } = follow([A, B, connector("c1", "a", "b"), connector("c2", "b", "a"), connector("keep", "b", "b")]);
    document.delete("a");
    expect(document.has("c1")).toBe(false);
    expect(document.has("c2")).toBe(false);
  });

  it("removes a dependent connector when the endpoint's removal is delivered from a deferred replica", () => {
    // A deferred document hears about a delete only on flush, so the cascade runs on flush too.
    const { document } = follow([A, B, connector("c", "a", "b")], true);
    document.flush();
    document.delete("a");
    document.flush();
    expect(document.has("a")).toBe(false);
    expect(document.has("c")).toBe(false);
  });

  it("does not remove a connector whose endpoint has not arrived yet", () => {
    const { document } = follow([B, connector("c", "a", "b")]);
    expect(document.has("c")).toBe(true);
    expect(document.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });
});

describe("canvas: connector follow, dangling connectors", () => {
  it("does not write, or throw, while an endpoint is missing, and computes the box once it arrives", () => {
    const document = memoryDocument<MemoryElement>({ elements: [B, connector("c", "a", "b")] });
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    expect(set).not.toHaveBeenCalled();
    document.insert(A);
    expect(document.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
  });

  it.each([0, -2, Number.NaN, Number.POSITIVE_INFINITY])("does not write for a stroke width of %s", (strokeWidth) => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c", "a", "b", { strokeWidth })] });
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    expect(set).not.toHaveBeenCalled();
    expect(document.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });

  it("does not write for an endpoint that is itself a connector", () => {
    const first = connector("c1", "a", "b");
    const second = connector("c2", "c1", "b");
    const document = memoryDocument<MemoryElement>({ elements: [A, B, first, second] });
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    expect(set.mock.calls.filter(([id]) => id === "c2")).toHaveLength(0);
  });

  it("does not write for a non-finite endpoint box", () => {
    const broken = shape("a", box(Number.NaN, 0, 10, 10));
    const document = memoryDocument<MemoryElement>({ elements: [broken, B, connector("c", "a", "b")] });
    const set = vi.spyOn(document, "set");
    followConnectors({ document, isConnector });
    expect(set).not.toHaveBeenCalled();
  });
});

describe("canvas: connector follow, overlapping endpoints", () => {
  it("writes a placeholder box at the two centres when the endpoints overlap", () => {
    const overlapping = shape("b", box(5, 5, 10, 10));
    const { document } = follow([A, overlapping, connector("c", "a", "b")]);
    // Centres (5,5) and (10,10): the placeholder is the connector reach around them.
    expect(document.get("c")?.bounds).toEqual(connectorBounds([{ x: 5, y: 5 }, { x: 10, y: 10 }], 2));
    expect(document.get("c")?.bounds.width).toBeGreaterThan(0);
  });
});

describe("canvas: connector follow, endpoint index", () => {
  it("stops following an old endpoint once a connector's endpoint is changed", () => {
    const C = shape("c-end", box(0, 60, 10, 10));
    const { document } = follow([A, B, C, connector("c", "a", "b")]);
    document.set("c", "toId", "c-end");
    // The old endpoint "b" no longer names the connector, so moving it must not touch the connector.
    const set = vi.spyOn(document, "set");
    document.set("b", "bounds", box(100, 0, 10, 10));
    expect(set.mock.calls.filter(([id]) => id === "c")).toHaveLength(0);
    expect(document.get("c")?.bounds).toEqual(expectedStraight(A.bounds, C.bounds));
  });

  it("follows a new endpoint once a connector names it", () => {
    const C = shape("c-end", box(0, 60, 10, 10));
    const { document } = follow([A, B, C, connector("c", "a", "b")]);
    document.set("c", "toId", "c-end");
    document.set("c-end", "bounds", box(0, 90, 10, 10));
    expect(document.get("c")?.bounds).toEqual(expectedStraight(A.bounds, box(0, 90, 10, 10)));
  });
});

describe("canvas: connector follow, deferred replicas", () => {
  it("settles on the final endpoint boxes after a flush that lands alongside another write", () => {
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c", "a", "b")], deferred: true });
    followConnectors({ document, isConnector });
    document.flush();
    // The endpoint moves on a remote replica; before the flush, another element is written too.
    document.set("a", "bounds", box(0, 60, 10, 10));
    document.set("b", "bounds", box(30, 60, 10, 10));
    document.insert(shape("d", box(200, 200, 5, 5)));
    document.flush();
    expect(document.get("c")?.bounds).toEqual(expectedStraight(box(0, 60, 10, 10), box(30, 60, 10, 10)));
  });
});

describe("canvas: connector follow, the predicate and the stop function", () => {
  it("consults the host's predicate, the one instance it was given", () => {
    // A typed predicate that records its calls: a vi.fn would lose the type guard the follower needs.
    const asked = vi.fn();
    const spied: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields => {
      asked(element.id);
      return isConnector(element);
    };
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c", "a", "b")] });
    followConnectors({ document, isConnector: spied });
    expect(asked).toHaveBeenCalled();
  });

  it("stops following when the returned function is called", () => {
    const { document, stop } = follow([A, B, connector("c", "a", "b")]);
    stop();
    document.set("a", "bounds", box(0, 60, 10, 10));
    expect(document.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
  });

  it("uses the route the connector's own routing names", () => {
    const { document } = follow([A, B, connector("c", "a", "b", { routing: "elbow" })]);
    const route = connectorRoute("elbow", A.bounds, B.bounds);
    expect(route).toBeDefined();
    expect(document.get("c")?.bounds).toEqual(connectorBounds(route ?? [], 2));
  });
});
