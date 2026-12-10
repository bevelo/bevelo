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
      const operation: Operation | null = config.policy === undefined ? "move" : config.policy({ modifiers, input, source, gap, item: null, ...(zone.entity === undefined ? {} : { targetZoneEntity: zone.entity }) });
      if (operation !== "move") return [null, null];
      if (gap === null) return [operation, null];
      if (zone.kind !== "list" || zone.track.lanes !== 1 || input !== "pointer") return [operation, gap];
      const rows = rowsFor(zone.track, source.carried);
      const index = overlapGap(zone, rows, state, dragPreviewOf(state), threshold) ?? pointerGap(zone, rows, state.pointer);
      const target: GapTarget = listGapTarget(zone, rows, index);
      return [operation, target];
    },
  };
}
