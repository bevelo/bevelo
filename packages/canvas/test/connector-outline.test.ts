// Connector ends on an element's own outline: a diamond's sides, an ellipse, a slanted edge. The
// route, its bounds and its hit area all come from the landed ends.

import { describe, expect, it } from "vite-plus/test";
import { connectorGeometry, connectorRoute, curvedControls, endPoint, sidePorts, type CanvasConnectorFields } from "../src/connector";
import type { ConnectorPredicate } from "../src/connector";
import { deriveConnectors } from "../src/connector-derive";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { insideOutline, nearestOnOutline, outlineCrossing, sameOutline, type ConnectorOutline } from "../src/outline";
import type { Point, Rect } from "../src/surface";

const A: Rect = { x: 0, y: 0, width: 100, height: 100 };

function diamond(box: Rect): ConnectorOutline {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return {
    kind: "polygon",
    points: [
      { x: cx, y: box.y },
      { x: box.x + box.width, y: cy },
      { x: cx, y: box.y + box.height },
      { x: box.x, y: cy },
    ],
  };
}

function ellipse(box: Rect): ConnectorOutline {
  return { kind: "ellipse", cx: box.x + box.width / 2, cy: box.y + box.height / 2, rx: box.width / 2, ry: box.height / 2, angle: 0 };
}

/** How far a point is from the outline. */
function offOutline(outline: ConnectorOutline, point: Point): number {
  const near = nearestOnOutline(outline, point);
  return Math.hypot(near.x - point.x, near.y - point.y);
}

describe("outline geometry", () => {
  it("finds where a ray leaves a diamond and an ellipse", () => {
    expect(outlineCrossing(diamond(A), { x: 50, y: 50 }, { x: 100, y: 0 }, true)).toEqual({ x: 75, y: 25 });
    const hit = outlineCrossing(ellipse(A), { x: 50, y: 50 }, { x: 100, y: 100 }, true)!;
    expect(hit.x).toBeCloseTo(50 + 50 * Math.SQRT1_2, 9);
    expect(hit.y).toBeCloseTo(50 + 50 * Math.SQRT1_2, 9);
  });

  it("tells inside from outside", () => {
    expect(insideOutline(diamond(A), { x: 50, y: 50 })).toBe(true);
    expect(insideOutline(diamond(A), { x: 5, y: 5 })).toBe(false);
    expect(insideOutline(ellipse(A), { x: 95, y: 95 })).toBe(false);
  });
});

describe("connector ends on outlines", () => {
  it("puts an unset end where the centre line leaves the shape", () => {
    expect(endPoint(A, diamond(A), { x: 350, y: 50 })).toEqual({ x: 100, y: 50 });
    // Off the axis, the end sits on the diamond's slanted side, inside the box's corner.
    const end = endPoint(A, diamond(A), { x: 350, y: 300 });
    expect(offOutline(diamond(A), end)).toBeLessThan(1e-9);
    expect(end.x).toBeLessThan(100);
    expect(end.y).toBeLessThan(100);
  });

  it("puts a corner anchor on the outline, not the box corner", () => {
    expect(endPoint(A, diamond(A), { x: 0, y: 0 }, "ne")).toEqual({ x: 75, y: 25 });
  });

  it("moves a point anchor onto the nearest outline point", () => {
    expect(endPoint(A, diamond(A), { x: 0, y: 0 }, { x: 1, y: 0 })).toEqual({ x: 75, y: 25 });
  });

  it("gives four side ports on the outline", () => {
    const ports = sidePorts(A, ellipse(A));
    expect(ports.map((port) => port.anchor)).toEqual(["n", "e", "s", "w"]);
    for (const port of ports) expect(offOutline(ellipse(A), port.point)).toBeLessThan(1e-9);
  });

  it("starts a curve on the outline and leaves along the side", () => {
    const below: Rect = { x: 300, y: 300, width: 100, height: 100 };
    const controls = curvedControls(A, below, { from: "e", to: "w", fromOutline: diamond(A), toOutline: ellipse(below) })!;
    expect(controls[0]).toEqual({ x: 100, y: 50 });
    expect(controls[1].y).toBe(50);
    expect(controls[3]).toEqual({ x: 300, y: 350 });
  });

  it("carries an elbow's end legs onto a slanted edge", () => {
    const leaning: ConnectorOutline = {
      kind: "polygon",
      points: [
        { x: 330, y: 0 },
        { x: 400, y: 0 },
        { x: 370, y: 100 },
        { x: 300, y: 100 },
      ],
    };
    const lower: Rect = { x: 300, y: 0, width: 100, height: 100 };
    const route = connectorRoute("elbow", { x: 0, y: 200, width: 100, height: 100 }, lower, { toOutline: leaning })!;
    const last = route.at(-1)!;
    expect(offOutline(leaning, last)).toBeLessThan(1e-9);
    const previous = route.at(-2)!;
    expect(previous.x === last.x || previous.y === last.y).toBe(true);
  });

  it("draws, bounds and hits the landed route", () => {
    const fields = { routing: "straight", strokeWidth: 2 } as const;
    const geometry = connectorGeometry(fields, A, { x: 300, y: 300, width: 100, height: 100 }, undefined, {
      from: diamond(A),
    })!;
    expect(offOutline(diamond(A), geometry.route[0]!)).toBeLessThan(1e-9);
    expect(geometry.bounds.x).toBeGreaterThan(50);
  });
});

describe("derived connectors follow outlines", () => {
  const isConnector: ConnectorPredicate<MemoryElement> = (element): element is MemoryElement & CanvasConnectorFields =>
    element.kind === "connector";

  it("re-solves when a shape changes outline but keeps its box", () => {
    const document = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: A, kind: "rect" },
        { id: "b", order: "b", bounds: { x: 300, y: 300, width: 100, height: 100 }, kind: "rect" },
        {
          id: "c",
          order: "c",
          bounds: { x: 0, y: 0, width: 1, height: 1 },
          kind: "connector",
          fromId: "a",
          toId: "b",
          routing: "straight",
          arrow: "end",
          strokeWidth: 2,
        },
      ],
    });
    const derived = deriveConnectors({
      document,
      isConnector,
      outline: (element) => (element.shapeKind === "diamond" ? diamond(element.bounds) : undefined),
    });
    expect(derived.geometry("c")!.route[0]).toEqual({ x: 100, y: 100 });
    document.set("a", "shapeKind", "diamond");
    expect(offOutline(diamond(A), derived.geometry("c")!.route[0]!)).toBeLessThan(1e-9);
    expect(derived.geometry("c")!.route[0]).not.toEqual({ x: 100, y: 100 });
    derived.destroy();
  });
});

describe("canvas: comparing outlines", () => {
  const ellipse: ConnectorOutline = { kind: "ellipse", cx: 0, cy: 0, rx: 10, ry: 5, angle: 0 };
  const diamond: ConnectorOutline = { kind: "polygon", points: [{ x: 0, y: -5 }, { x: 5, y: 0 }, { x: 0, y: 5 }, { x: -5, y: 0 }] };

  it("tells the same shape at the same place from any change", () => {
    expect(sameOutline(undefined, undefined)).toBe(true);
    expect(sameOutline(ellipse, undefined)).toBe(false);
    expect(sameOutline(undefined, diamond)).toBe(false);
    expect(sameOutline(ellipse, diamond)).toBe(false);
    expect(sameOutline(ellipse, { ...ellipse })).toBe(true);
    for (const change of [{ cx: 1 }, { cy: 1 }, { rx: 11 }, { ry: 6 }, { angle: 0.1 }]) {
      expect(sameOutline(ellipse, { ...ellipse, ...change } as ConnectorOutline)).toBe(false);
    }
    expect(sameOutline(diamond, { kind: "polygon", points: diamond.points.map((point) => ({ ...point })) })).toBe(true);
    expect(sameOutline(diamond, { kind: "polygon", points: diamond.points.slice(1) })).toBe(false);
    expect(sameOutline(diamond, { kind: "polygon", points: diamond.points.map((point, index) => (index === 2 ? { x: point.x + 1, y: point.y } : point)) })).toBe(false);
    expect(sameOutline(diamond, { kind: "polygon", points: diamond.points.map((point, index) => (index === 2 ? { x: point.x, y: point.y + 1 } : point)) })).toBe(false);
  });
});

