// Editor block target projection: pointer-local before/after, interior and lateral-wrap
// intent over one flattened tree zone. The ordinary placement stays key-based; the edge
// travels as target facts for the host's document commands.
//
// @experimental — may change in any minor release.

import { rectContains } from "@bevelo/runtime/geometry";
import type { DragPlugin, DropEdge, GapTarget, Operation, Placement, TreeZone } from "./state";
import { rowsFor } from "./rows";
import { subtreeEnd } from "./tree";
import type { Rows } from "./rows";

export interface EditorBlocksOptions {
  /** Whether `key` can receive interior children. Schema rules stay with the host. */
  acceptsInterior(key: string): boolean;
  /** Whether the whole surface of `key` means an interior drop, such as an empty lane. */
  interiorOnly?(key: string): boolean;
  /** Enables middle-band `beside-start` and `beside-end` intent. Default true. */
  readonly lateralWrap?: boolean;
}

function edgeAt(localX: number, localY: number, interior: boolean, lateralWrap: boolean): DropEdge {
  if (localY < 0.25) return "before";
  if (localY > 0.75) return "after";
  if (lateralWrap) {
    if (localX < 0.3) return "beside-start";
    if (localX > 0.7) return "beside-end";
  }
  if (interior) return "into";
  return localY < 0.5 ? "before" : "after";
}

function nestingAllowed(zone: TreeZone, parentId: string | null, depth: number, ids: readonly string[], height: number): boolean {
  if (depth + height > (zone.maxDepth ?? Number.POSITIVE_INFINITY)) return false;
  return zone.canNest?.(parentId, ids) ?? true;
}

function placementFor(
  zone: TreeZone,
  index: number,
  edge: DropEdge,
  carried: ReadonlySet<string>,
): { readonly placement: Placement; readonly depth: number } {
  const key = zone.track.keyAt(index);
  const depth = zone.depthOf(key);
  const seat = zone.outline.placement(zone, index, carried);
  if (edge === "into") return { placement: { parentId: key, before: null }, depth: depth + 1 };
  if (edge === "before" || edge === "beside-start") return { placement: { parentId: seat.parentId, before: key }, depth };
  return { placement: { parentId: seat.parentId, before: seat.before }, depth };
}


/** The visual row gap before the target, or after its whole subtree. */
function gapIndex(zone: TreeZone, rows: Rows, index: number, edge: DropEdge): number {
  if (edge === "before" || edge === "beside-start") return rows.rankOf(index);
  const end = subtreeEnd(zone.track, zone.depthOf, index);
  return end >= zone.track.count ? rows.count : rows.rankOf(end);
}

/**
 * Move-only target projection for document editor blocks. Pointer drags classify the item
 * under the true pointer by verdeln-compatible local fractions; keyboard drags keep the
 * engine's ordinary tree target. Exact item rects are required, so compressed virtual tracks
 * without `rectOf` do not pretend to support lateral geometry.
 */
export function editorBlocks(options: EditorBlocksOptions): DragPlugin<"move"> {
  const lateralWrap = options.lateralWrap ?? true;
  return {
    zoneAt(layout, point, _previous, _hysteresis, source) {
      // Item-local intent belongs to the true pointer, not the preview centre: a left-edge
      // handle can push that centre outside the document while the pointer is still inside it.
      const pointer =
        source === undefined
          ? point
          : { x: point.x + source.grab.x - source.size.width / 2, y: point.y + source.grab.y - source.size.height / 2 };
      return layout.zones.find((zone) => rectContains(zone.frame, pointer));
    },
    choose(config, state, gap, _hit, zone) {
      const { modifiers, input, source } = state;
      const operation: Operation | null = config.policy === undefined ? "move" : config.policy({ modifiers, input, source, gap, item: null });
      if (operation !== "move") return [null, null];
      if (zone.kind !== "tree" || zone.axis !== "y" || zone.track.lanes !== 1 || input !== "pointer") return [operation, gap];

      // The outline gap can be null when depth-first tree rules reject the sibling seat.
      // Pointer intent is classified before that seat is chosen: an interior drop may still
      // be legal, and the edge-specific projection below applies the same nesting rules.
      const { track } = zone;
      const index = track.indexAt(state.pointer.y - zone.origin.y);
      if (index < 0) return [operation, null];
      const key = track.keyAt(index);
      const carried = new Set(source.carried);
      if (carried.has(key)) return [operation, null];
      const rect = track.rectOf?.(index);
      if (rect === undefined) return [operation, null];

      const left = zone.origin.x + rect.x;
      const top = zone.origin.y + rect.y;
      const localX = rect.width > 0 ? (state.pointer.x - left) / rect.width : 0.5;
      const localY = rect.height > 0 ? (state.pointer.y - top) / rect.height : 0.5;
      const interior = options.acceptsInterior(key);
      const edge = options.interiorOnly?.(key) === true ? "into" : edgeAt(localX, localY, interior, lateralWrap);
      const projected = placementFor(zone, index, edge, carried);
      const parentId = projected.placement.parentId;
      if (!nestingAllowed(zone, parentId, projected.depth, source.ids, source.height)) return [operation, null];

      const rows = rowsFor(track, source.carried);
      const target: GapTarget = {
        kind: "gap",
        zoneId: zone.id,
        placement: projected.placement,
        index: gapIndex(zone, rows, index, edge),
        depth: projected.depth,
        facts: { key, edge },
        siblingShifts: false,
      };
      return [operation, target];
    },
  };
}
