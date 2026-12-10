// Shared target geometry for the reducer and its target-projection plugins. Private to dnd.

import { slotAt } from "@bevelo/runtime/geometry";
import type { ItemTrack, Rect } from "@bevelo/runtime/geometry";
import type { Dragging, GapTarget, Hit, Operation, Zone } from "./state";
import type { Rows } from "./rows";

/** The dragged preview rect for a drag state. */
export function dragPreviewOf<Op extends Operation>(state: Dragging<Op>): Rect {
  const { pointer, source } = state;
  return { x: pointer.x - source.grab.x, y: pointer.y - source.grab.y, width: source.size.width, height: source.size.height };
}

/** The list target at a non-carried row gap. */
export function listGapTarget(zone: Zone, rows: Rows, gap: number): GapTarget {
  return {
    kind: "gap",
    zoneId: zone.id,
    placement: { parentId: zone.id, before: gap < rows.count ? rows.key(gap) : null },
    index: gap,
    depth: 0,
  };
}

/** The gap and item at a content offset. One lane decides by the main axis, lanes by the cross axis. */
export function slotHit(track: ItemTrack, rows: Rows, main: number, crossFraction: number, withItem = true): Pick<Hit, "gap" | "item"> {
  if (track.count === 0) return { gap: 0, item: null };
  const slot = slotAt(track, main, crossFraction);
  const size = track.sizeOf(slot);
  const position =
    track.lanes > 1
      ? crossFraction * track.lanes - (slot % track.lanes)
      : size > 0
        ? (main - track.startOf(slot)) / size
        : 0.5;
  const rank = rows.rankOf(slot);
  return {
    gap: rows.hasCarried(slot) || position <= 0.5 ? rank : rank + 1,
    item: withItem ? { key: track.keyAt(slot), index: slot, part: position < 1 / 3 ? "before" : position > 2 / 3 ? "after" : "inside" } : null,
  };
}
