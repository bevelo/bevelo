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
  DropResult,
  ItemHit,
  Modifiers,
  Operation,
  Root,
  Zone,
} from "./state";

/**
 * Several zones: a lift may land in any registered zone. Entering a zone needs `hysteresis` px
 * of penetration while the previous zone is within `hysteresis` px, and the cross-axis arrow
 * keys step a keyboard drag to the neighbour zone, in registration order.
 */
export function boardZones(): DragPlugin {
  return {
    zoneAt(layout, point, previous, hysteresis) {
      const under = layout.zones.find((zone) => rectContains(zone.frame, point));
      const prior = zoneById(layout, previous?.zoneId);
      if (prior === undefined || under === prior) return under;
      if (under !== undefined && rectContains(expandRect(under.frame, -hysteresis), point)) return under;
      return rectContains(expandRect(prior.frame, hysteresis), point) ? prior : under;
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
      const operation = policy === undefined ? operationFor(modifiers, list) : policy({ modifiers, input, source, gap, item });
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
