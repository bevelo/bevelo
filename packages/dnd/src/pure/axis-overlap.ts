// Overlap-first axis reorder: table rows and columns commit when the dragged band covers
// enough of a target band, with pointer midpoint geometry as the fallback.
//
// @experimental — may change in any minor release.

import type { DragPlugin, Dragging, GapTarget, Operation, Zone } from "./state";
import { mainOf, sizeAlong } from "./layout";
import { rowsFor } from "./rows";
import type { Rows } from "./rows";
import type { Point, Rect } from "@bevelo/runtime/geometry";
import { dragPreviewOf, listGapTarget, slotHit } from "./target";

export interface AxisOverlapOptions {
  /** Fraction of a target item the preview must cover before overlap wins. Default 0.5. */
  readonly threshold?: number;
  /**
   * How a multi-row carry paints its target. `block` keeps siblings moving as one carried block;
   * `indicator` keeps siblings in place and exposes the exact insertion edge. Default `block`.
   */
  readonly multiSelection?: "block" | "indicator";
}

function indicatorTarget(target: GapTarget, rows: Rows): GapTarget {
  const before = target.placement.before;
  if (before !== null) return { ...target, facts: { key: before, edge: "before" }, siblingShifts: false };
  if (target.index === 0) return { ...target, siblingShifts: false };
  return { ...target, facts: { key: rows.key(target.index - 1), edge: "after" }, siblingShifts: false };
}

function pointerGap(zone: Zone, rows: Rows, pointer: Point): number {
  const { axis, origin, track } = zone;
  const main = mainOf(pointer, axis) - mainOf(origin, axis);
  return slotHit(track, rows, main, 0).gap;
}

function overlapGap(zone: Zone, rows: Rows, state: Dragging<Operation>, preview: Rect, threshold: number): number | null {
  const { axis, track } = zone;
  const sourceIndex = track.indexOf(state.source.primary);
  if (sourceIndex < 0) return null;
  const previewStart = mainOf(preview, axis);
  const previewEnd = previewStart + sizeAlong(preview, axis);
  const contentStart = previewStart - mainOf(zone.origin, axis);
  const contentEnd = previewEnd - mainOf(zone.origin, axis);
  if (contentEnd <= 0 || contentStart >= track.total) return null;
  let bestIndex = -1;
  let bestOverlap = 0;
  const first = track.indexAt(Math.max(0, contentStart));
  for (let index = Math.max(0, first); index < track.count; index += 1) {
    if (track.startOf(index) >= contentEnd) break;
    if (rows.hasCarried(index)) continue;
    const start = mainOf(zone.origin, axis) + track.startOf(index);
    const size = track.sizeOf(index);
    if (size <= 0) continue;
    const overlap = Math.max(0, Math.min(previewEnd, start + size) - Math.max(previewStart, start)) / size;
    if (overlap >= threshold && overlap > bestOverlap) {
      bestOverlap = overlap;
      bestIndex = index;
    }
  }
  if (bestIndex < 0) return null;
  const rank = rows.rankOf(bestIndex);
  return bestIndex > sourceIndex ? rank + 1 : rank;
}

/**
 * Move-only target projection for table-like row/column reorder. The preview rectangle is the
 * dragged band: covering `threshold` of a target band inserts relative to that band; otherwise
 * the pointer's midpoint geometry decides. A selection still projects the primary preview band:
 * carrying more rows changes what drops, not where the primary band overlaps. Keyboard drags
 * keep the engine's ordinary slot target.
 */
export function axisOverlap(options: AxisOverlapOptions = {}): DragPlugin<"move"> {
  const threshold = options.threshold ?? 0.5;
  return {
    choose(config, state, gap, _hit, zone) {
      const { modifiers, input, source } = state;
      let target = gap;
      const rows = zone.kind === "list" && zone.track.lanes === 1 ? rowsFor(zone.track, source.carried) : undefined;
      if (gap !== null && rows !== undefined && input === "pointer") {
        const index = overlapGap(zone, rows, state, dragPreviewOf(state), threshold) ?? pointerGap(zone, rows, state.pointer);
        target = listGapTarget(zone, rows, index);
      }
      if (target !== null && rows !== undefined && source.carried.length > 1 && options.multiSelection === "indicator") {
        target = indicatorTarget(target, rows);
      }
      const operation: Operation | null = config.policy === undefined ? "move" : config.policy({ modifiers, input, source, gap: target, item: null, ...(zone.entity === undefined ? {} : { targetZoneEntity: zone.entity }) });
      if (operation !== "move") return [null, null];
      return [operation, target];
    },
  };
}
