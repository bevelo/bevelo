// Align and distribute, as new positions for boxes. Pure: the session writes the results.
//
// - Align puts every box's chosen edge or centre on the selection's matching line: the leftmost
//   left edge, the centre of the union box, the bottommost bottom edge, and so on.
// - Distribute keeps the first and last box (by position on the axis) where they are and spaces the
//   others so the gaps between neighbours are equal. Fewer than three boxes do not move.
//
// @experimental — first cut of align and distribute; may change in any minor release.

import type { Rect } from "@bevelo/core";

/** The six alignments. */
export type AlignMode = "left" | "centre" | "right" | "top" | "middle" | "bottom";

/** The new position of each box that moves, by id. */
export type Placement = Map<string, { readonly x: number; readonly y: number }>;

/** Aligns boxes, by id. Boxes already on the line are left out of the result. */
export function alignBoxes(boxes: ReadonlyMap<string, Rect>, mode: AlignMode): Placement {
  const all = [...boxes.values()];
  const out: Placement = new Map();
  if (all.length < 2) return out;
  const left = Math.min(...all.map((box) => box.x));
  const top = Math.min(...all.map((box) => box.y));
  const right = Math.max(...all.map((box) => box.x + box.width));
  const bottom = Math.max(...all.map((box) => box.y + box.height));
  for (const [id, box] of boxes) {
    let { x, y } = box;
    if (mode === "left") x = left;
    if (mode === "centre") x = (left + right) / 2 - box.width / 2;
    if (mode === "right") x = right - box.width;
    if (mode === "top") y = top;
    if (mode === "middle") y = (top + bottom) / 2 - box.height / 2;
    if (mode === "bottom") y = bottom - box.height;
    if (x !== box.x || y !== box.y) out.set(id, { x, y });
  }
  return out;
}

/** Spaces boxes evenly along an axis, keeping the outermost two in place. */
export function distributeBoxes(boxes: ReadonlyMap<string, Rect>, axis: "x" | "y"): Placement {
  const out: Placement = new Map();
  if (boxes.size < 3) return out;
  const startOf = (box: Rect): number => (axis === "x" ? box.x : box.y);
  const sizeOf = (box: Rect): number => (axis === "x" ? box.width : box.height);
  const sorted = [...boxes.entries()].sort(([leftId, a], [rightId, b]) => startOf(a) - startOf(b) || (leftId < rightId ? -1 : 1));
  const first = sorted[0]![1];
  const last = sorted[sorted.length - 1]![1];
  const span = startOf(last) + sizeOf(last) - startOf(first);
  const occupied = sorted.reduce((sum, [, box]) => sum + sizeOf(box), 0);
  const gap = (span - occupied) / (sorted.length - 1);
  let cursor = startOf(first);
  for (const [id, box] of sorted) {
    if (cursor !== startOf(box)) out.set(id, axis === "x" ? { x: cursor, y: box.y } : { x: box.x, y: cursor });
    cursor += sizeOf(box) + gap;
  }
  return out;
}
