// Reorder maths: the permutation a one-item move produces, the offsets that
// make the move visible while it happens, and the slot a point drops into.
//
// These are the pure answers a reorderable list needs; they are not a drag
// session. A list that already has an active id and a pointer can ask this
// module "what order results?", "what should each row look like mid-move?" and
// "which slot is under the cursor?" without touching a sensor or the DOM. The
// rectangle helpers take measured rects in visual order and never measure.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect } from "./geometry";
import { center } from "./geometry";
import type { Axis } from "./multi-container";

/**
 * One item's travel between two slots. `from` and `to` are indices in the list
 * as it is being rendered; `dx`/`dy` are the offset to add to the item's
 * current rect to put it on its destination slot's centre. The moved item and
 * each displaced neighbour get one, so a renderer can apply them all with a
 * single loop and a CSS transform.
 */
export interface ReorderOffset {
  readonly from: number;
  readonly to: number;
  readonly dx: number;
  readonly dy: number;
}

/**
 * The visual half of one move: the item that travels the longest distance and
 * the neighbours that shift one slot to close the gap. The relative order of
 * `displaced` follows the list, not the direction of travel.
 */
export interface ReorderMove {
  readonly moved: ReorderOffset;
  readonly displaced: readonly ReorderOffset[];
}

/**
 * The order after moving the item at `from` to `to`.
 *
 * Pure and stable: the input array is never touched, and the moved item keeps
 * its relative order against everything else. Out-of-range indices and a move
 * onto the item's own slot both return a copy of the input unchanged — the
 * answer a caller can use without a branch, matching `applySort`'s treatment
 * of an unknown id.
 */
export function reorder<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (!Number.isInteger(from) || !Number.isInteger(to)) return next;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return next;
  }
  const [moved] = next.splice(from, 1);
  // Unreachable once from is in range, but the array stays total without it.
  if (moved === undefined) return [...items];
  next.splice(to, 0, moved);
  return next;
}

/**
 * The order after moving one item, under the name the sortable library gives it.
 *
 * `arrayMove` is `reorder` with the reference's one extra rule: a negative `to`
 * counts back from the end, so -1 is the last slot, and a `to` equal to the
 * length appends (the slot after the last one a host reads from the list). Both
 * are normalised to an index and handed to `reorder`, so there is one
 * implementation of the move and one contract for its edges: an index that names
 * a slot in the list moves the item, and an index that names nothing returns a
 * copy unchanged. That last part is this engine's answer, not the reference's,
 * which would splice `undefined` into the list.
 *
 * A migrate-and-rename host imports `arrayMove` in every commit handler, so the
 * name exists here; the permutation it computes is `reorder`'s.
 */
export function arrayMove<T>(items: readonly T[], from: number, to: number): T[] {
  const target = to < 0 ? items.length + to : to;
  if (!Number.isInteger(from) || !Number.isInteger(target)) return [...items];
  // Appending is the one move the reference allows that has no index of its own: the
  // item's slot goes, then the item goes last, which is reorder's last-slot move.
  if (target === items.length) return reorder(items, from, items.length - 1);
  return reorder(items, from, target);
}

/**
 * The offsets that animate a move inside one list.
 *
 * The moved item travels from its own slot's centre to the destination slot's
 * centre. Every slot it passes is filled by its neighbour shifting one place
 * towards the vacated slot: moving down, the rows after it move up; moving up,
 * the rows before it move down. Because the offsets are centres rather than
 * rect origins, they also carry a perpendicular component when the rects are
 * laid out in a grid.
 *
 * Returns undefined for an out-of-range move (nothing sensible to animate), and
 * a zero-length move for `from === to` (the caller may skip work, but the answer
 * is still usable). Broken (NaN) rects give NaN offsets rather than throwing:
 * this runs inside a pointer handler.
 */
export function moveWithin(
  rects: readonly Rect[],
  from: number,
  to: number,
): ReorderMove | undefined {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return undefined;
  if (from < 0 || from >= rects.length || to < 0 || to >= rects.length) return undefined;
  const origin = rects[from];
  const destination = rects[to];
  if (origin === undefined || destination === undefined) return undefined;
  const moved = offsetBetween(origin, destination, from, to);
  if (from === to) return { moved, displaced: [] };

  const displaced: ReorderOffset[] = [];
  if (from < to) {
    // The gap opens where the item left, so each passed row moves one slot up.
    for (let index = from + 1; index <= to; index += 1) {
      const rect = rects[index];
      const target = rects[index - 1];
      if (rect !== undefined && target !== undefined) {
        displaced.push(offsetBetween(rect, target, index, index - 1));
      }
    }
  } else {
    // Moving up: each passed row moves one slot down, in list order.
    for (let index = to; index < from; index += 1) {
      const rect = rects[index];
      const target = rects[index + 1];
      if (rect !== undefined && target !== undefined) {
        displaced.push(offsetBetween(rect, target, index, index + 1));
      }
    }
  }
  return { moved, displaced };
}

/** The centre-to-centre offset from one slot's rect to another's. */
function offsetBetween(
  from: Rect,
  to: Rect,
  fromIndex: number,
  toIndex: number,
): ReorderOffset {
  const start = center(from);
  const end = center(to);
  return { from: fromIndex, to: toIndex, dx: end.x - start.x, dy: end.y - start.y };
}

/**
 * The slot a point would drop into, by the midpoint rule: an item owns the half
 * of its rect before its centre, so the index is the number of rects whose
 * centre the point has passed. That is the insertion index in the list as it is
 * rendered (before the dragged item is removed); a same-list caller adjusts for
 * the removal the same way `applyBoardMove` does.
 *
 * A point exactly on a midpoint counts as past it, which is the tie-break a
 * pointer expects: dropping on the line between two items goes after the first
 * one. The axis names the coordinate that orders the rects — horizontal for a
 * rail, vertical for a column. Broken rects are skipped rather than allowed to
 * decide where an item lands, and a non-finite point has no slot to report and
 * returns 0 (the insertion that cannot put the item on the wrong side of a
 * valid midpoint).
 */
export function dropIndexAt(rects: readonly Rect[], point: Point, axis: Axis): number {
  const coordinate = axis === "vertical" ? point.y : point.x;
  if (!Number.isFinite(coordinate)) return 0;
  let index = 0;
  for (const rect of rects) {
    const midpoint = axis === "vertical" ? center(rect).y : center(rect).x;
    if (!Number.isFinite(midpoint)) continue;
    if (midpoint <= coordinate) index += 1;
  }
  return index;
}
