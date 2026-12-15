// Shared frame geometry for multi-zone collision plugins.

import type { Point } from "@bevelo/runtime/geometry";
import { expandRect, rectContains } from "@bevelo/runtime/geometry";
import { sizeAlong } from "./layout";
import type { DragLayout, DragSource, Zone } from "./state";

export const areaOf = (zone: Zone): number => Math.abs(zone.frame.width * zone.frame.height);

export function distanceToFrame(zone: Zone, point: Point): number {
  const { frame } = zone;
  const left = frame.x + Math.min(0, frame.width);
  const right = frame.x + Math.max(0, frame.width);
  const top = frame.y + Math.min(0, frame.height);
  const bottom = frame.y + Math.max(0, frame.height);
  const x = point.x < left ? left - point.x : point.x > right ? point.x - right : 0;
  const y = point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
  return Math.hypot(x, y);
}

export const insideBy = (zone: Zone, point: Point, by: number): boolean => rectContains(expandRect(zone.frame, -by), point);

export function chooseZone(
  layout: DragLayout,
  point: Point,
  overlap: "registration" | "smallest",
  outside: "none" | "nearest",
): Zone | undefined {
  let containing: Zone | undefined;
  let containingArea = 0;
  let nearest: Zone | undefined;
  let nearestDistance = 0;
  let nearestArea = 0;
  for (const zone of layout.zones) {
    if (rectContains(zone.frame, point)) {
      const area = areaOf(zone);
      if (containing === undefined || (overlap === "smallest" && area < containingArea)) {
        containing = zone;
        containingArea = area;
      }
    }
    if (outside === "nearest") {
      const distance = distanceToFrame(zone, point);
      const area = areaOf(zone);
      if (nearest === undefined || distance < nearestDistance || (distance === nearestDistance && area < nearestArea)) {
        nearest = zone;
        nearestDistance = distance;
        nearestArea = area;
      }
    }
  }
  return containing ?? nearest;
}

/**
 * Whether `point` still holds the zone the drag is over: its frame with a `hysteresis` margin,
 * and past the end of a list the room its rows take once the gap for a row from elsewhere opens.
 */
export function holdsZone(zone: Zone, point: Point, hysteresis: number, source: DragSource | undefined): boolean {
  const rect = expandRect(zone.frame, hysteresis);
  const room = zone.kind === "list" && source && source.zoneId !== zone.id ? sizeAlong(source.size, zone.axis) : 0;
  return rectContains(zone.axis === "y" ? { ...rect, height: rect.height + room } : { ...rect, width: rect.width + room }, point);
}
