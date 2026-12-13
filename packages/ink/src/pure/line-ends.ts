// Procedural line-end marker geometry for the ten reference marker families.
// @experimental — may change in any minor release.

import type { InkLineEndKind } from "./types";

type Point = { readonly x: number; readonly y: number };

function strip(points: readonly Point[], thickness: number, closed = false): Point[] {
  if (points.length < 2) return [];
  const half = thickness / 2;
  const left: Point[] = [];
  const right: Point[] = [];
  const count = closed ? points.length : points.length;
  for (let i = 0; i < count; i += 1) {
    const point = points[i]!;
    const previous = points[(i - 1 + count) % count]!;
    const next = points[(i + 1) % count]!;
    const usePrevious = closed || i > 0 ? previous : point;
    const useNext = closed || i + 1 < count ? next : point;
    const dx = useNext.x - usePrevious.x;
    const dy = useNext.y - usePrevious.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    left.push({ x: point.x + nx * half, y: point.y + ny * half });
    right.push({ x: point.x - nx * half, y: point.y - ny * half });
  }
  return [...left, ...right.reverse()];
}

function circle(cx: number, cy: number, radius: number): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    result.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return result;
}

function ring(cx: number, cy: number, radius: number, thickness: number): Point[][] {
  const innerRadius = Math.max(0.01, radius - thickness);
  const result: Point[][] = [];
  for (let i = 0; i < 24; i += 1) {
    const a0 = (i / 24) * Math.PI * 2;
    const a1 = ((i + 1) / 24) * Math.PI * 2;
    result.push([
      { x: cx + Math.cos(a0) * radius, y: cy + Math.sin(a0) * radius },
      { x: cx + Math.cos(a1) * radius, y: cy + Math.sin(a1) * radius },
      { x: cx + Math.cos(a1) * innerRadius, y: cy + Math.sin(a1) * innerRadius },
      { x: cx + Math.cos(a0) * innerRadius, y: cy + Math.sin(a0) * innerRadius },
    ]);
  }
  return result;
}

/**
 * Filled polygon geometry for a marker, in local stroke coordinates.
 * The marker tip is at `(0,0)` and positive local x points outward along the stroke.
 */
export function lineEndPolygons(kind: InkLineEndKind, width: number): readonly (readonly Point[])[] {
  if (!(width > 0) || kind === "line") return [];
  const w = width;
  const length = w * 1.8;
  const half = w * 0.62;
  const strokeWidth = Math.max(0.5, w * 0.13);
  switch (kind) {
    case "filledArrow":
      return [[{ x: 0, y: 0 }, { x: -length, y: -half }, { x: -length * 0.76, y: 0 }, { x: -length, y: half }]];
    case "simpleArrow":
      return [
        strip([{ x: 0, y: 0 }, { x: -length, y: -half }], strokeWidth),
        strip([{ x: 0, y: 0 }, { x: -length, y: half }], strokeWidth),
      ];
    case "openArrow":
      return [
        strip([{ x: 0, y: 0 }, { x: -length, y: -half }, { x: -length * 0.76, y: 0 }, { x: -length, y: half }, { x: 0, y: 0 }], strokeWidth),
      ];
    case "invertedArrow":
      return [[{ x: 0, y: 0 }, { x: length * 0.72, y: -half }, { x: length, y: 0 }, { x: length * 0.72, y: half }]];
    case "filledSquare":
      return [[{ x: -length, y: -half }, { x: 0, y: -half }, { x: 0, y: half }, { x: -length, y: half }]];
    case "openSquare":
      return [strip([{ x: -length, y: -half }, { x: 0, y: -half }, { x: 0, y: half }, { x: -length, y: half }, { x: -length, y: -half }], strokeWidth)];
    case "filledCircle":
      return [circle(-w * 0.72, 0, w * 0.72)];
    case "openCircle":
      return ring(-w * 0.72, 0, w * 0.72, strokeWidth);
    case "filledDiamond":
      return [[{ x: 0, y: 0 }, { x: -w * 0.85, y: -half }, { x: -length, y: 0 }, { x: -w * 0.85, y: half }]];
  }
}
