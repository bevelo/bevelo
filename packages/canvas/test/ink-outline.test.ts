// The variable-width ink outline: width follows pressure, ends are round and tapered, degenerate
// strokes still paint, and the box strokeBounds and placedGeometry agree on is the painted box.

import { describe, expect, it } from "vite-plus/test";
import { drawStroke, placedGeometry, strokeBounds } from "../src/draw";
import type { InkPoint } from "../src/draw";
import { hasPressure, polygonBounds, strokeOutline } from "../src/ink-outline";

/** A straight horizontal stroke from 0 to 100 at one pressure, a sample every 2 units. */
function straight(pressure: number | ((x: number) => number)): InkPoint[] {
  const points: InkPoint[] = [];
  for (let x = 0; x <= 100; x += 2) {
    points.push({ x, y: 0, pressure: typeof pressure === "number" ? pressure : pressure(x) });
  }
  return points;
}

/** The outline's thickness across x: the spread of its vertices' y within a narrow band around x. */
function thicknessAt(polygon: readonly { x: number; y: number }[], x: number): number {
  const near = polygon.filter((vertex) => Math.abs(vertex.x - x) <= 1.01);
  const ys = near.map((vertex) => vertex.y);
  return Math.max(...ys) - Math.min(...ys);
}

/** A curve with a pressure that rises and falls, the shape a hand makes. */
function curve(count: number): InkPoint[] {
  const points: InkPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const t = index / (count - 1);
    points.push({
      x: 300 + Math.cos(t * Math.PI * 1.5) * 120,
      y: 400 + Math.sin(t * Math.PI * 1.5) * 90,
      pressure: 0.2 + 0.7 * Math.sin(t * Math.PI),
    });
  }
  return points;
}

function allFinite(polygon: readonly { x: number; y: number }[]): boolean {
  return polygon.every((vertex) => Number.isFinite(vertex.x) && Number.isFinite(vertex.y));
}

describe("strokeOutline: width follows pressure", () => {
  it("is the nominal width at pressure 0.5, away from the tapers", () => {
    const polygon = strokeOutline(straight(0.5), { size: 8, streamline: 0 });
    expect(thicknessAt(polygon, 50)).toBeCloseTo(8, 6);
  });

  it("grows monotonically with pressure", () => {
    const widths = [0, 0.25, 0.5, 0.75, 1].map((pressure) => thicknessAt(strokeOutline(straight(pressure), { size: 8, streamline: 0 }), 50));
    for (let index = 1; index < widths.length; index += 1) {
      expect(widths[index]).toBeGreaterThan(widths[index - 1] ?? Number.POSITIVE_INFINITY);
    }
    // The default thinning 0.6: no press is 0.4 of the nominal width, a full press 1.6 of it.
    expect(widths[0]).toBeCloseTo(8 * 0.4, 6);
    expect(widths[4]).toBeCloseTo(8 * 1.6, 6);
  });

  it("varies along one stroke as its pressure does", () => {
    const polygon = strokeOutline(straight((x) => (x < 50 ? 0.2 : 0.9)), { size: 8, streamline: 0 });
    expect(thicknessAt(polygon, 70)).toBeGreaterThan(thicknessAt(polygon, 30) * 2);
  });

  it("ignores pressure at thinning 0", () => {
    const soft = thicknessAt(strokeOutline(straight(0.1), { size: 8, thinning: 0, streamline: 0 }), 50);
    const hard = thicknessAt(strokeOutline(straight(0.9), { size: 8, thinning: 0, streamline: 0 }), 50);
    expect(soft).toBeCloseTo(hard, 9);
  });
});

describe("strokeOutline: ends", () => {
  it("tapers: the tips are narrower than the body", () => {
    const polygon = strokeOutline(straight(0.5), { size: 8, streamline: 0 });
    expect(thicknessAt(polygon, 2)).toBeLessThan(thicknessAt(polygon, 50) / 2);
    expect(thicknessAt(polygon, 98)).toBeLessThan(thicknessAt(polygon, 50) / 2);
  });

  it("caps each end with a half circle past the last sample", () => {
    // No taper, so each cap has the body's radius and reaches 4 units past each end, on the axis.
    const polygon = strokeOutline(straight(0.5), { size: 8, streamline: 0, taperStart: 0, taperEnd: 0 });
    const box = polygonBounds(polygon);
    expect(box?.x).toBeCloseTo(-4, 1);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(104, 1);
    // Round, not square: the cap's vertices sit on the circle about the end point.
    const capVertices = polygon.filter((vertex) => vertex.x > 100);
    expect(capVertices.length).toBeGreaterThan(4);
    for (const vertex of capVertices) expect(Math.hypot(vertex.x - 100, vertex.y)).toBeCloseTo(4, 9);
  });

  it("keeps the release point: the streamlined line still ends on the last sample", () => {
    const polygon = strokeOutline(straight(0.5), { size: 8, streamline: 0.8, taperStart: 0, taperEnd: 0 });
    const box = polygonBounds(polygon);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(104, 1);
  });
});

describe("strokeOutline: degenerate input", () => {
  it("no points is no polygon", () => {
    expect(strokeOutline([], { size: 4 })).toEqual([]);
  });

  it("one point is a circle of the radius its pressure gives", () => {
    const polygon = strokeOutline([{ x: 10, y: 20, pressure: 1 }], { size: 4 });
    expect(polygon.length).toBeGreaterThan(8);
    // Pressure 1, thinning 0.6: radius 2 · 1.6.
    for (const vertex of polygon) expect(Math.hypot(vertex.x - 10, vertex.y - 20)).toBeCloseTo(3.2, 9);
  });

  it("two points is a capsule with no NaN", () => {
    const polygon = strokeOutline([{ x: 0, y: 0, pressure: 0.5 }, { x: 10, y: 0, pressure: 0.5 }], { size: 4 });
    expect(polygon.length).toBeGreaterThan(4);
    expect(allFinite(polygon)).toBe(true);
    const box = polygonBounds(polygon);
    expect(box?.width).toBeGreaterThan(10);
    expect(box?.height).toBeGreaterThan(0);
  });

  it("two points on one spot is a dot, not a NaN normal", () => {
    const polygon = strokeOutline([{ x: 5, y: 5, pressure: 0.3 }, { x: 5, y: 5, pressure: 0.6 }], { size: 4 });
    expect(polygon.length).toBeGreaterThan(0);
    expect(allFinite(polygon)).toBe(true);
  });

  it("a reversal and broken samples give finite vertices", () => {
    const polygon = strokeOutline(
      [
        { x: 0, y: 0, pressure: 0.5 },
        { x: Number.NaN, y: 3, pressure: 0.5 },
        { x: 10, y: 0, pressure: Number.NaN },
        { x: 0, y: 0, pressure: 2 },
        { x: 10, y: 0, pressure: -1 },
      ],
      { size: 4, streamline: 0 },
    );
    expect(polygon.length).toBeGreaterThan(0);
    expect(allFinite(polygon)).toBe(true);
  });

  it("a size that is not positive paints nothing", () => {
    expect(strokeOutline(straight(0.5), { size: 0 })).toEqual([]);
    expect(strokeOutline(straight(0.5), { size: Number.NaN })).toEqual([]);
  });
});

describe("strokeBounds with an outline", () => {
  it("is exactly the outline polygon's box", () => {
    const points = curve(80);
    expect(strokeBounds(points, 6, true)).toEqual(polygonBounds(strokeOutline(points, { size: 6 })));
  });

  it("covers every vertex drawStroke fills", () => {
    const points = curve(80);
    const box = strokeBounds(points, 6, true);
    const vertices: { x: number; y: number }[] = [];
    const ctx = {
      moveTo: (x: number, y: number) => vertices.push({ x, y }),
      lineTo: (x: number, y: number) => vertices.push({ x, y }),
      beginPath: () => undefined,
      closePath: () => undefined,
      fill: () => undefined,
      stroke: () => {
        throw new Error("an outline is filled, not stroked");
      },
      setLineDash: () => undefined,
    } as unknown as CanvasRenderingContext2D;
    drawStroke(ctx, points, { stroke: "#000", strokeWidth: 6, outline: true });
    expect(vertices.length).toBeGreaterThan(80);
    for (const vertex of vertices) {
      expect(vertex.x).toBeGreaterThanOrEqual(box.x);
      expect(vertex.y).toBeGreaterThanOrEqual(box.y);
      expect(vertex.x).toBeLessThanOrEqual(box.x + box.width);
      expect(vertex.y).toBeLessThanOrEqual(box.y + box.height);
    }
    // Tight: the box touches the outline on all four sides.
    expect(Math.min(...vertices.map((vertex) => vertex.x))).toBe(box.x);
    expect(Math.max(...vertices.map((vertex) => vertex.y))).toBe(box.y + box.height);
  });

  it("reaches past half the width where the pen pressed hard", () => {
    const points = straight(1);
    const plain = strokeBounds(points, 4);
    const outlined = strokeBounds(points, 4, true);
    expect(outlined.height).toBeGreaterThan(plain.height);
  });

  it("a one-point stroke gets a positive box", () => {
    const box = strokeBounds([{ x: 5, y: 5, pressure: 0.5 }], 4, true);
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
  });

  it("without an outline it is the plain box, pressure or not", () => {
    expect(strokeBounds([{ x: 10, y: 20, pressure: 1 }, { x: 30, y: 40, pressure: 0 }], 4)).toEqual({ x: 8, y: 18, width: 24, height: 24 });
  });
});

describe("placedGeometry with an outline", () => {
  const width = 6;

  it("is the identity for a freshly created element", () => {
    const points = curve(60);
    expect(placedGeometry(points, strokeBounds(points, width, true), width, true)).toEqual(points);
  });

  it("a move lands the outline on the moved box and keeps the pressure", () => {
    const points = curve(60);
    const natural = strokeBounds(points, width, true);
    const moved = { ...natural, x: natural.x + 37.5, y: natural.y - 12.25 };
    const placed = placedGeometry(points, moved, width, true);
    const box = strokeBounds(placed, width, true);
    expect(box.x).toBeCloseTo(moved.x, 9);
    expect(box.y).toBeCloseTo(moved.y, 9);
    expect(box.width).toBeCloseTo(moved.width, 9);
    expect(box.height).toBeCloseTo(moved.height, 9);
    expect(placed.map((point) => point.pressure)).toEqual(points.map((point) => point.pressure));
  });

  it("a resize lands the outline on the new box, and the width does not scale", () => {
    const points = curve(60);
    const natural = strokeBounds(points, width, true);
    const grown = { x: natural.x - 20, y: natural.y + 5, width: natural.width * 1.8, height: natural.height * 0.6 };
    const placed = placedGeometry(points, grown, width, true);
    const box = strokeBounds(placed, width, true);
    expect(box.x).toBeCloseTo(grown.x, 6);
    expect(box.y).toBeCloseTo(grown.y, 6);
    expect(box.x + box.width).toBeCloseTo(grown.x + grown.width, 6);
    expect(box.y + box.height).toBeCloseTo(grown.y + grown.height, 6);
    // The thickest part is still the thickest the pressure gives: 1.6 × width at most.
    const straightPlaced = placedGeometry(straight(1), { x: 0, y: 0, width: 400, height: 40 }, width, true);
    expect(thicknessAt(strokeOutline(straightPlaced, { size: width, streamline: 0 }), 200)).toBeCloseTo(width * 1.6, 6);
  });

  it("a box thinner than the outline collapses that axis without NaN", () => {
    const points = curve(30);
    const placed = placedGeometry(points, { x: 100, y: 100, width: 2, height: 200 }, width, true);
    expect(placed.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
    const xs = placed.map((point) => point.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0, 9);
  });
});

describe("hasPressure", () => {
  it("is whether any sample carries a pressure", () => {
    expect(hasPressure([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBe(false);
    expect(hasPressure([{ x: 0, y: 0 }, { x: 1, y: 1, pressure: 0.5 }])).toBe(true);
  });
});
