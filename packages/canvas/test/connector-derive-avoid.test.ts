// Derived connectors that depend on more than their endpoints: an avoiding elbow re-solves when an
// element in its region changes, and a label grows the derived bounds.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import { connectorGeometry, connectorLabelBox, elbowAvoidRoute, elbowRoute, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { polylineCrosses } from "../src/connector-avoid";
import { deriveConnectors } from "../src/connector-derive";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { CanvasChange } from "../src/types";

const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
  element.kind === "connector";

function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

function shape(id: string, bounds: Rect, kind = "rect"): MemoryElement {
  return { id, order: id, bounds, kind };
}

function connector(id: string, overrides: Partial<CanvasConnectorFields> = {}): MemoryElement {
  return {
    id,
    order: "z" + id,
    bounds: box(0, 0, 1, 1),
    kind: "connector",
    fromId: "a",
    toId: "b",
    routing: "elbow-avoid",
    arrow: "end",
    strokeWidth: 2,
    ...overrides,
  };
}

const A = box(0, 0, 50, 50);
const B = box(300, 0, 50, 50);
const WALL = box(140, -20, 40, 90);

function setup(elements: readonly MemoryElement[], isObstacle?: (element: MemoryElement) => boolean) {
  const document = memoryDocument<MemoryElement>({ elements });
  const derived = deriveConnectors({ document, isConnector, ...(isObstacle === undefined ? {} : { isObstacle }) });
  const changes: CanvasChange[] = [];
  derived.document.subscribe((change) => changes.push(change));
  return { document, derived, view: derived.document, changes };
}

describe("deriveConnectors: elbow-avoid", () => {
  it("routes around an obstacle in the document, and the derived bounds cover the detour", () => {
    const { derived, view } = setup([shape("a", A), shape("b", B), shape("w", WALL), connector("c")]);
    const geometry = derived.geometry("c")!;
    expect(polylineCrosses(geometry.route, WALL)).toBe(false);
    expect(geometry.route).toEqual(elbowAvoidRoute(A, B, [WALL]));
    expect(view.get("c")?.bounds).toEqual(geometry.bounds);
  });

  it("a plain elbow over the same document ignores the obstacle, as it always did", () => {
    const { derived } = setup([shape("a", A), shape("b", B), shape("w", WALL), connector("c", { routing: "elbow" })]);
    expect(derived.geometry("c")?.route).toEqual(elbowRoute(A, B));
  });

  it("reports the connector changed when an obstacle it routed around moves, and re-solves", () => {
    const { document, derived, view, changes } = setup([shape("a", A), shape("b", B), shape("w", WALL), connector("c")]);
    const before = view.get("c")!.bounds;
    changes.length = 0;
    // Out of the way: the route straightens to the plain elbow.
    document.set("w", "y", 600);
    expect(changes.some((change) => change.ids.includes("c"))).toBe(true);
    expect(derived.geometry("c")?.route).toEqual(elbowRoute(A, B));
    expect(view.get("c")!.bounds).not.toEqual(before);
  });

  it("reports the connector changed when an element moves into its region", () => {
    const { document, derived, changes } = setup([shape("a", A), shape("b", B), shape("w", box(140, 600, 40, 90)), connector("c")]);
    expect(derived.geometry("c")?.route).toEqual(elbowRoute(A, B));
    changes.length = 0;
    document.set("w", "y", -20);
    expect(changes.some((change) => change.ids.includes("c"))).toBe(true);
    expect(polylineCrosses(derived.geometry("c")!.route, WALL)).toBe(false);
  });

  it("re-solves when an obstacle is inserted or removed", () => {
    const { document, derived, changes } = setup([shape("a", A), shape("b", B), connector("c")]);
    derived.geometry("c");
    changes.length = 0;
    document.insert(shape("w", WALL));
    expect(changes.some((change) => change.ids.includes("c"))).toBe(true);
    expect(polylineCrosses(derived.geometry("c")!.route, WALL)).toBe(false);
    changes.length = 0;
    document.delete("w");
    expect(changes.some((change) => change.ids.includes("c"))).toBe(true);
    expect(derived.geometry("c")?.route).toEqual(elbowRoute(A, B));
  });

  it("does not report the connector for a change outside its region", () => {
    const { document, derived, changes } = setup([shape("a", A), shape("b", B), shape("far", box(2000, 2000, 10, 10)), connector("c")]);
    derived.geometry("c");
    changes.length = 0;
    document.set("far", "x", 2100);
    expect(changes.some((change) => change.ids.includes("c"))).toBe(false);
  });

  it("does not route around elements the host says are not obstacles", () => {
    const { derived } = setup(
      [shape("a", A), shape("b", B), shape("w", WALL, "frame"), connector("c")],
      (element) => element.kind !== "frame",
    );
    expect(derived.geometry("c")?.route).toEqual(elbowRoute(A, B));
  });

  it("writes nothing to the document", () => {
    const { document, view } = setup([shape("a", A), shape("b", B), shape("w", WALL), connector("c")]);
    view.get("c");
    expect(document.get("c")?.bounds).toEqual(box(0, 0, 1, 1));
  });
});

describe("deriveConnectors: labels", () => {
  it("the derived bounds include the label's box", () => {
    const tall = box(300, -200, 50, 50);
    const { view, derived } = setup([shape("a", A), shape("b", tall), connector("c", { routing: "straight", label: "a long label here" })]);
    const geometry = derived.geometry("c")!;
    const label = connectorLabelBox(geometry.route, "a long label here")!;
    const bounds = view.get("c")!.bounds;
    expect(bounds.x).toBeLessThanOrEqual(label.x);
    expect(bounds.y).toBeLessThanOrEqual(label.y);
    expect(bounds.x + bounds.width).toBeGreaterThanOrEqual(label.x + label.width);
    expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(label.y + label.height);
    expect(bounds).toEqual(connectorGeometry({ routing: "straight", strokeWidth: 2, label: "a long label here" }, A, tall)!.bounds);
  });

  it("writing a label re-derives the bounds", () => {
    const { document, view } = setup([shape("a", A), shape("b", box(60, 0, 20, 50)), connector("c", { routing: "straight" })]);
    const before = view.get("c")!.bounds;
    document.set("c", "label", "a label much wider than the gap");
    const after = view.get("c")!.bounds;
    expect(after.width).toBeGreaterThan(before.width);
  });
});
