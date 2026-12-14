// Layout facts every reducer branch reads: axis helpers, slot positions, where a key sits,
// and deep equality over plain state data. Private to the pure layer; the reducer and its
// plugins share it.

import type { Axis, Point, Size } from "@bevelo/runtime/geometry";
import type { DragLayout, Placement, Zone } from "./state";

export const zero: Point = { x: 0, y: 0 };

export const mainOf = (point: Point, axis: Axis): number => (axis === "x" ? point.x : point.y);
export const crossOf = (point: Point, axis: Axis): number => (axis === "x" ? point.y : point.x);
export const along = (axis: Axis, main: number, cross: number): Point =>
  axis === "x" ? { x: main, y: cross } : { x: cross, y: main };
/** The frame's cross-axis start and size. */
export const crossSpan = (zone: Zone): [number, number] =>
  zone.axis === "x" ? [zone.frame.y, zone.frame.height] : [zone.frame.x, zone.frame.width];
export const lanesOf = (zone: Zone): number => Math.max(1, zone.track.lanes);
export const sizeAlong = (size: Size, axis: Axis): number => (axis === "x" ? size.width : size.height);

/** Deep equality over the plain data a state holds: hits, targets, points, modifiers. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  );
}

/** The rows below `index` that travel with it: its visible tree descendants, none in a list. */
export function subtreeOf(zone: Zone, index: number): { readonly end: number; readonly height: number } {
  return zone.kind === "tree" ? zone.outline.subtree(zone, index) : { end: index + 1, height: 0 };
}

/** Where `index` sits by key, skipping carried keys. */
export function placementOf(zone: Zone, index: number, carried: ReadonlySet<string>): Placement {
  if (zone.kind === "tree") return zone.outline.placement(zone, index, carried);
  const { track } = zone;
  let next = index + 1;
  while (next < track.count && carried.has(track.keyAt(next))) next += 1;
  return { parentId: zone.id, before: next < track.count ? track.keyAt(next) : null };
}

/** The offset that moves `index`'s slot in `zone` onto slot `to` of `toZone`. */
export function slotDelta(zone: Zone, index: number, toZone: Zone, to: number): Point {
  const a = slotPosition(toZone, to);
  const b = slotPosition(zone, index);
  return { x: a.x - b.x, y: a.y - b.y };
}

/** The slot's viewport position: main from the track, cross from its lane. */
export function slotPosition(zone: Zone, index: number): Point {
  const { axis, origin, track } = zone;
  return along(
    axis,
    mainOf(origin, axis) + track.startOf(index),
    crossOf(origin, axis) + (index % lanesOf(zone)) * (crossSpan(zone)[1] / lanesOf(zone)),
  );
}

export function zoneById(layout: DragLayout, id: string | undefined): Zone | undefined {
  return layout.zones.find((zone) => zone.id === id);
}

const locateCache = new WeakMap<DragLayout, Map<string, { zone: Zone; index: number } | null>>();

export function locate(layout: DragLayout, key: string): { zone: Zone; index: number } | undefined {
  if (layout.zones.length <= 1) {
    const zone = layout.zones[0];
    if (zone === undefined) return undefined;
    const index = zone.track.indexOf(key);
    return index >= 0 ? { zone, index } : undefined;
  }
  let cache = locateCache.get(layout);
  if (cache === undefined) {
    cache = new Map();
    locateCache.set(layout, cache);
  }
  const hit = cache.get(key);
  if (hit !== undefined) return hit ?? undefined;
  for (const zone of layout.zones) {
    const index = zone.track.indexOf(key);
    if (index >= 0) {
      const found = { zone, index };
      cache.set(key, found);
      return found;
    }
  }
  cache.set(key, null);
  return undefined;
}
