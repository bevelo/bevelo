// The reducer plugins: several zones, the operations beyond move, and a selection's carry.
// Each fills its hooks on `DragPlugin`; the reducer reaches a branch here only through a
// plugin the host installed, so a single list ships none of it.
//
// @experimental — may change in any minor release.

import type { Point } from "@bevelo/runtime/geometry";
import { expandRect, rectContains } from "@bevelo/runtime/geometry";
import { locate, placementOf, slotDelta, subtreeOf, zero, zoneById } from "./layout";
import type {
  Carry,
  DragLayout,
  DragPlugin,
  DragSource,
  DropResult,
  Hit,
  ItemHit,
  Modifiers,
  Operation,
  Root,
  Zone,
} from "./state";

/** Product-specific zone priority. Set `sticky:false` when this must fully own the answer. */
export type ZoneCollision = (
  zones: readonly Zone[],
  point: Point,
  previous: Hit | null,
  source?: DragSource,
) => Zone | undefined;

export interface BoardZonesOptions {
  /** Overlapping containing zones: registration order or smallest frame first. Default smallest. */
  readonly overlap?: "registration" | "smallest";
  /** Outside every zone: no target or the nearest frame. Default none. */
  readonly outside?: "none" | "nearest";
  /** Product-specific priority over the zones. Sticky still applies unless disabled. */
  readonly collision?: ZoneCollision;
  /** Keep the prior zone through hysteresis unless a smaller containing zone wins. Default true. */
  readonly sticky?: boolean;
}

const areaOf = (zone: Zone): number => Math.abs(zone.frame.width * zone.frame.height);

function distanceToFrame(zone: Zone, point: Point): number {
  const { frame } = zone;
  const left = frame.x + Math.min(0, frame.width);
  const right = frame.x + Math.max(0, frame.width);
  const top = frame.y + Math.min(0, frame.height);
  const bottom = frame.y + Math.max(0, frame.height);
  const x = point.x < left ? left - point.x : point.x > right ? point.x - right : 0;
  const y = point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
  return Math.hypot(x, y);
}

function insideBy(zone: Zone, point: Point, by: number): boolean {
  const { frame } = zone;
  const left = frame.x + Math.min(0, frame.width) + by;
  const right = frame.x + Math.max(0, frame.width) - by;
  const top = frame.y + Math.min(0, frame.height) + by;
  const bottom = frame.y + Math.max(0, frame.height) - by;
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

function chooseZone(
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
 * Several zones: a lift may land in any registered zone. Overlapping zones choose the smallest
 * containing frame by default, so a nested target wins over its lane. Entering a zone needs
 * `hysteresis` px of penetration while the previous zone is within `hysteresis` px, except that
 * a strictly smaller containing zone wins at once. The cross-axis arrow keys step a keyboard
 * drag to the neighbour zone, in registration order.
 */
export function boardZones(options: BoardZonesOptions = {}): DragPlugin {
  const overlap = options.overlap ?? "smallest";
  const outside = options.outside ?? "none";
  const sticky = options.sticky ?? true;
  return {
    zoneAt(layout, point, previous, hysteresis, source) {
      const under =
        options.collision === undefined
          ? chooseZone(layout, point, overlap, outside)
          : options.collision(layout.zones, point, previous, source);
      const prior = zoneById(layout, previous?.zoneId);
      if (!sticky || prior === undefined || under === prior) return under;
      const smallerContains = layout.zones.some(
        (zone) => zone !== prior && rectContains(zone.frame, point) && areaOf(zone) < areaOf(prior),
      );
      const penetrates = under !== undefined && insideBy(under, point, hysteresis);
      if (!smallerContains && !penetrates && rectContains(expandRect(prior.frame, hysteresis), point)) return prior;
      return under;
    },
    across: (layout, zone, by) => layout.zones[layout.zones.indexOf(zone) + by],
  };
}

/**
 * The operation the platform modifiers ask for, when `operations` allows it, else the first
 * operation. Alt with Ctrl or Meta, or Ctrl with Shift, links; Alt or Ctrl copies.
 */
export function operationFor<Op extends Operation>(modifiers: Modifiers, operations: readonly Op[]): Op | null {
  const { alt, ctrl, meta, shift } = modifiers;
  const wanted: Operation | null =
    (alt && (ctrl || meta)) || (ctrl && shift) ? "link" : alt || ctrl ? "copy" : null;
  const allowed = operations.find((op) => op === wanted);
  return allowed ?? operations[0] ?? null;
}

/**
 * The operations a drop may make, `move` included only when listed. Move and copy target the
 * gap; swap and link target the item under the preview. The default policy is
 * `operationFor(modifiers, list)`; a swap needs a single dragged id.
 */
export function operations<const Op extends Operation>(list: readonly Op[]): DragPlugin<Op> {
  return {
    choose(config, state, gap, hit, zone) {
      const { source, modifiers, input } = state;
      const carried = new Set(source.carried);
      const item: ItemHit | null =
        hit.item === null || carried.has(hit.item.key) ? null : { kind: "item", zoneId: zone.id, key: hit.item.key, index: hit.item.index };
      const { policy } = config;
      const operation =
        policy === undefined
          ? operationFor(modifiers, list)
          : policy({ modifiers, input, source, gap, item, ...(zone.entity === undefined ? {} : { targetZoneEntity: zone.entity }) });
      if (operation === null || !list.includes(operation as Op) || (operation === "swap" && source.ids.length > 1)) return [null, null];
      if (operation === "move" || operation === "copy") return [operation, gap];
      if (item === null) return [operation, null];
      const { ids, from, primary } = source;
      if (operation === "link") return [operation, { ...item, result: { operation, zone: zone.id, ids, from, onto: item.key }, shift: zero }];
      const home = locate(state.layout, primary);
      const result: DropResult = { operation, zone: zone.id, ids: [primary], from: [from[0]!], with: item.key, withFrom: placementOf(zone, item.index, carried) };
      const shift: Point = home === undefined ? zero : slotDelta(zone, item.index, home.zone, home.index);
      return [operation, { ...item, result, shift }];
    },
  };
}

/**
 * The carry of a selection: every chosen key that is in some zone, in zone then track order.
 * Each root brings its subtree, and a root inside an earlier root's subtree travels with that
 * root instead of becoming one. A primary outside `ids` lifts alone.
 */
export function carrySelection(layout: DragLayout, ids: readonly string[], primary: string): Carry {
  const chosen = new Set(ids.includes(primary) ? ids : [primary]);
  const placed: (Root & { readonly order: number })[] = [];
  layout.zones.forEach((zone, order) => {
    for (const key of chosen) {
      const index = zone.track.indexOf(key);
      if (index >= 0) {
        chosen.delete(key);
        placed.push({ key, zone, order, index });
      }
    }
  });
  placed.sort((a, b) => a.order - b.order || a.index - b.index);
  const roots: Root[] = [];
  const carried: string[] = [];
  let height = 0;
  let covered: Zone | undefined;
  let coveredEnd = -1;
  for (const root of placed) {
    const { zone, index } = root;
    if (zone === covered && index < coveredEnd) continue;
    roots.push(root);
    const subtree = subtreeOf(zone, index);
    covered = zone;
    coveredEnd = subtree.end;
    height = Math.max(height, subtree.height);
    for (let at = index; at < coveredEnd; at += 1) carried.push(zone.track.keyAt(at));
  }
  return { roots, carried, height };
}
