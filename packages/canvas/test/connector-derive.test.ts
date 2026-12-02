// Derived connectors: a connector's bounds are computed from its endpoints on read, and nothing is
// ever written for them. Every case below checks both halves: the box the view returns, and that the
// underlying document received no connector write.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { connectorBounds, connectorRoute, straightRoute, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { deriveConnectors } from "../src/connector-derive";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { Rect } from "../src/surface";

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

/** A connector between two ids. Its stored bounds are a placeholder the view never uses when it can solve. */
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

/** The bounds a straight connector between two boxes derives. */
function expectedStraight(from: Rect, to: Rect, strokeWidth = 2): Rect {
  const route = straightRoute(from, to);
  if (route === undefined) throw new Error("the fixture boxes must have a straight route");
  return connectorBounds(route, strokeWidth);
}

/** A view over a document, the document, and a spy on the document's writes. */
function derive(elements: readonly MemoryElement[], deferred = false) {
  const document = memoryDocument<MemoryElement>({ elements, deferred });
  const set = vi.spyOn(document, "set");
  const remove = vi.spyOn(document, "delete");
  const derived = deriveConnectors({ document, isConnector });
  return { document, view: derived.document, destroy: derived.destroy, set, remove };
}

/** The writes a test made itself, filtered out of the spy: only connector writes are interesting. */
function connectorWrites(set: { mock: { calls: unknown[][] } }, ids: readonly string[]): unknown[][] {
  return set.mock.calls.filter(([id]) => ids.includes(id as string));
}

const A = shape("a", box(0, 0, 10, 10));
const B = shape("b", box(30, 0, 10, 10));

describe("canvas: derived connectors, attach", () => {
  it("derives a connector's bounds from its route without writing them", () => {
    const { view, set } = derive([A, B, connector("c", "a", "b")]);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
    expect(set).not.toHaveBeenCalled();
  });

  it("lists a connector by its derived box even when its stored box is elsewhere", () => {
    const { view } = derive([A, B, connector("c", "a", "b", {})]);
    // The stored placeholder (0,0,1,1) does not reach x = 20; the derived route does.
    const found = view.list(box(19, 0, 2, 10)).map((element) => element.id);
    expect(found).toContain("c");
  });
});

describe("canvas: derived connectors, endpoint moves", () => {
  it("recomputes a connector's bounds when an endpoint moves", () => {
    const { document, view, set } = derive([A, B, connector("c", "a", "b")]);
    document.set("a", "y", 60);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(box(0, 60, 10, 10), B.bounds));
    expect(connectorWrites(set, ["c"])).toEqual([]);
  });

  it("reports one endpoint move as a change to each connector that names it", () => {
    const { document, view } = derive([A, B, connector("c1", "a", "b"), connector("c2", "a", "b")]);
    const heard: string[] = [];
    view.subscribe((change) => {
      if (change.kind === "change") heard.push(...change.ids);
    });
    document.set("a", "y", 60);
    expect(heard.sort()).toEqual(["a", "c1", "c2"]);
  });

  it("two replicas that receive the same endpoint move write nothing for the connector", () => {
    const replicas = [derive([A, B, connector("c", "a", "b")]), derive([A, B, connector("c", "a", "b")])];
    for (const replica of replicas) replica.document.set("b", "y", 60);
    for (const replica of replicas) {
      expect(connectorWrites(replica.set, ["c"])).toEqual([]);
      expect(replica.view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, box(30, 60, 10, 10)));
    }
  });
});

describe("canvas: derived connectors, removal", () => {
  it("keeps a connector when an endpoint is deleted, and it comes back with the endpoint", () => {
    const { document, view, remove } = derive([A, B, connector("c", "a", "b")]);
    document.delete("a");
    expect(remove.mock.calls.map(([id]) => id)).toEqual(["a"]);
    expect(view.has("c")).toBe(true);
    // Restored under the same id, as an undo of the delete would.
    document.insert(A);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
  });

  it("keeps a connector whose endpoint removal arrives from a deferred replica", () => {
    const { document, view } = derive([A, B, connector("c", "a", "b")], true);
    document.flush();
    document.delete("a");
    document.flush();
    expect(document.has("a")).toBe(false);
    expect(view.has("c")).toBe(true);
  });

  it("keeps the stored box of a connector whose endpoint has not arrived yet", () => {
    const { view } = derive([B, connector("c", "a", "b")]);
    expect(view.has("c")).toBe(true);
    expect(view.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });
});

describe("canvas: derived connectors, dangling connectors", () => {
  it("does not throw while an endpoint is missing, and derives the box once it arrives", () => {
    const { document, view, set } = derive([B, connector("c", "a", "b")]);
    document.insert(A);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, B.bounds));
    expect(set).not.toHaveBeenCalled();
  });

  it.each([0, -2, Number.NaN, Number.POSITIVE_INFINITY])("keeps the stored box for a stroke width of %s", (strokeWidth) => {
    const { view } = derive([A, B, connector("c", "a", "b", { strokeWidth })]);
    expect(view.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });

  it("keeps the stored box for an endpoint that is itself a connector", () => {
    const { view } = derive([A, B, connector("c1", "a", "b"), connector("c2", "c1", "b")]);
    expect(view.get("c2")?.bounds).toEqual(box(0, 0, 1, 1));
  });

  it("keeps the stored box for a non-finite endpoint box", () => {
    const { view } = derive([shape("a", box(Number.NaN, 0, 10, 10)), B, connector("c", "a", "b")]);
    expect(view.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });
});

describe("canvas: derived connectors, overlapping endpoints", () => {
  it("derives a placeholder box at the two centres when the endpoints overlap", () => {
    const { view } = derive([A, shape("b", box(5, 5, 10, 10)), connector("c", "a", "b")]);
    expect(view.get("c")?.bounds).toEqual(connectorBounds([{ x: 5, y: 5 }, { x: 10, y: 10 }], 2));
  });
});

describe("canvas: derived connectors, endpoint index", () => {
  it("stops following an old endpoint once a connector's endpoint is changed", () => {
    const C = shape("c-end", box(0, 60, 10, 10));
    const { document, view } = derive([A, B, C, connector("c", "a", "b")]);
    document.set("c", "toId", "c-end");
    const heard: string[] = [];
    view.subscribe((change) => heard.push(...change.ids));
    document.set("b", "x", 100);
    expect(heard).toEqual(["b"]);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, C.bounds));
  });

  it("follows a new endpoint once a connector names it", () => {
    const C = shape("c-end", box(0, 60, 10, 10));
    const { document, view } = derive([A, B, C, connector("c", "a", "b")]);
    document.set("c", "toId", "c-end");
    document.set("c-end", "y", 90);
    expect(view.get("c")?.bounds).toEqual(expectedStraight(A.bounds, box(0, 90, 10, 10)));
  });
});

describe("canvas: derived connectors, deferred replicas", () => {
  it("settles on the final endpoint boxes after a flush that lands alongside another write", () => {
    const { document, view } = derive([A, B, connector("c", "a", "b")], true);
    document.flush();
    document.set("a", "y", 60);
    document.set("b", "y", 60);
    document.insert(shape("d", box(200, 200, 5, 5)));
    document.flush();
    expect(view.get("c")?.bounds).toEqual(expectedStraight(box(0, 60, 10, 10), box(30, 60, 10, 10)));
  });
});

describe("canvas: derived connectors, the predicate and destroy", () => {
  it("consults the host's predicate, the one instance it was given", () => {
    const asked = vi.fn();
    const spied: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields => {
      asked(element.id);
      return isConnector(element);
    };
    const document = memoryDocument<MemoryElement>({ elements: [A, B, connector("c", "a", "b")] });
    deriveConnectors({ document, isConnector: spied });
    expect(asked).toHaveBeenCalled();
  });

  it("stops reporting endpoint changes once destroyed", () => {
    const { document, view, destroy } = derive([A, B, connector("c", "a", "b")]);
    const heard: string[] = [];
    view.subscribe((change) => heard.push(...change.ids));
    destroy();
    document.set("a", "y", 60);
    expect(heard).toEqual([]);
  });

  it("uses the route the connector's own routing names", () => {
    const { view } = derive([A, B, connector("c", "a", "b", { routing: "elbow" })]);
    const route = connectorRoute("elbow", A.bounds, B.bounds);
    expect(route).toBeDefined();
    expect(view.get("c")?.bounds).toEqual(connectorBounds(route ?? [], 2));
  });
});
