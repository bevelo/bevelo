// Shared target geometry for the reducer and its target-projection plugins. Private to dnd.

import { slotAt } from "@bevelo/runtime/geometry";
import type { ItemTrack, Point, Rect } from "@bevelo/runtime/geometry";
import type { Dragging, GapTarget, Hit, Operation, Zone } from "./state";
import type { Rows } from "./rows";
import { crossOf, crossSpan, lanesOf, mainOf, sizeAlong } from "./layout";


/** The pointer sample a target projection reads. `preview` and `center` are in viewport coordinates. */
export interface DragSample {
  readonly pointer: Point;
  readonly preview: Rect;
  readonly center: Point;
}

/** Geometry of the item in a hit. Fractions are pointer-local and unclamped; overlap is the preview's main-axis cover of the item. */
export interface TargetItemFacts {
  readonly key: string;
  readonly index: number;
  readonly rect: Rect;
  readonly mainFraction: number;
  readonly crossFraction: number;
  readonly overlap: number;
}

/** Ephemeral hit geometry. It is derived during resolution, not stored in state, so stable hits keep their reference. */
export interface TargetFacts {
  readonly gap: number;
  readonly item: TargetItemFacts | null;
}

/** The dragged preview rect for a drag state. */
export function dragPreviewOf<Op extends Operation>(state: Dragging<Op>): Rect {
  const { pointer, source } = state;
  return { x: pointer.x - source.grab.x, y: pointer.y - source.grab.y, width: source.size.width, height: source.size.height };
}

/** The pointer sample for a drag state: the dragged preview rect and the centre hit testing uses. */
export function dragSampleOf<Op extends Operation>(state: Dragging<Op>): DragSample {
  const preview = dragPreviewOf(state);
  return {
    pointer: state.pointer,
    preview,
    center: { x: preview.x + preview.width / 2, y: preview.y + preview.height / 2 },
  };
}


export const itemRectOf = (zone: Zone, index: number) => {
  const { axis, origin, track } = zone;
  const lanes = lanesOf(zone);
  const laneSize = crossSpan(zone)[1] / lanes;
  const main = mainOf(origin, axis) + track.startOf(index);
  const cross = crossOf(origin, axis) + (index % lanes) * laneSize;
  const size = track.sizeOf(index);
  return axis === "x" ? { x: main, y: cross, width: size, height: laneSize } : { x: cross, y: main, width: laneSize, height: size };
};

const fractionIn = (start: number, size: number, value: number): number => (size > 0 ? (value - start) / size : 0.5);

/** Ephemeral target geometry for one hit. Target projections call it only when they need it. */
export function targetFactsOf(zone: Zone, hit: Hit, sample: DragSample): TargetFacts {
  if (hit.item === null) return { gap: hit.gap, item: null };
  const { key, index } = hit.item;
  const rect = itemRectOf(zone, index);
  const { axis } = zone;
  const rectMain = mainOf(rect, axis);
  const mainSize = sizeAlong(rect, axis);
  const previewStart = mainOf(sample.preview, axis);
  const overlap =
    mainSize > 0
      ? Math.max(0, Math.min(previewStart + sizeAlong(sample.preview, axis), rectMain + mainSize) - Math.max(previewStart, rectMain)) / mainSize
      : 0;
  return {
    gap: hit.gap,
    item: {
      key,
      index,
      rect,
      mainFraction: fractionIn(rectMain, mainSize, mainOf(sample.pointer, axis)),
      crossFraction: fractionIn(crossOf(rect, axis), axis === "x" ? rect.height : rect.width, crossOf(sample.pointer, axis)),
      overlap,
    },
  };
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
