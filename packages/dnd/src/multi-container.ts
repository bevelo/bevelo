// A board is several containers and one drag. This module is the policy the
// single-list sortable module does not have: which container the pointer is
// over, where in that container the item would land, and what the containers
// look like after the drop. Everything here is pure and returns new values, so
// a board can be rendered from a snapshot and tested without a browser.
//
// The session still owns the drag: it knows the active id and the delta. A board
// feeds the session's measured items to its collision strategy and asks this
// module the cross-container questions, which is why nothing here reads a
// sensor, a clock or the DOM.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect } from "./geometry";
import { rectContains } from "./geometry";

/** An item's place in a container: identity, position and measured rect. */
export interface ItemRect {
  readonly id: string;
  readonly index: number;
  readonly rect: Rect;
}

/**
 * One drop container: its id, the area it occupies, and its items in visual
 * order. The items' index fields agree with their positions; applyBoardMove
 * renumbers them after a move so that stays true.
 */
export interface Container {
  readonly id: string;
  readonly rect: Rect;
  readonly items: readonly ItemRect[];
}

/**
 * What a board knows mid-drag: the containers, which item is being dragged and
 * which container it came from, and the last insertion slot that was reported.
 * over is null until a move has been resolved; it is the caller's memory of the
 * last valid target when a later point falls outside every container.
 */
export interface BoardState {
  readonly containers: readonly Container[];
  readonly active: { readonly id: string; readonly containerId: string } | null;
  readonly over: { readonly containerId: string; readonly index: number } | null;
}

/** The axis an insertion index is measured along. */
export type Axis = "vertical" | "horizontal";

/** The slot a point would insert into. */
export interface Insertion {
  readonly index: number;
}

/**
 * One container change: where the dragged item came from and where it would
 * land. A move inside one container names it on both sides; the destination
 * index is measured in the container as it still contains the item, which is
 * why applyBoardMove adjusts it when the item moves down.
 */
export interface BoardMove {
  readonly from: { readonly containerId: string; readonly index: number };
  readonly to: { readonly containerId: string; readonly index: number };
}

/**
 * The innermost container under a point.
 *
 * "Innermost" is the smallest area, not the last in the array: an inner drop
 * zone is necessarily smaller than the zone around it, and the array order is
 * the renderer's, which a caller should not have to sort specially. A tie
 * between equal areas keeps the first container in input order, matching the
 * tie-break every collision strategy already uses. Zero-sized and broken rects
 * are not answers rather than errors: this runs inside a pointer handler.
 */
export function containerAt(
  containers: readonly Container[],
  point: Point,
): Container | undefined {
  let best: Container | undefined;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const container of containers) {
    if (!rectContains(container.rect, point)) continue;
    const area = Math.abs(container.rect.width * container.rect.height);
    // NaN loses every comparison; skipping it explicitly keeps the "best" from
    // being decided by a broken measurement that happened to sort first.
    if (Number.isNaN(area)) continue;
    if (best === undefined || area < bestArea) {
      best = container;
      bestArea = area;
    }
  }
  return best;
}

/**
 * The insertion index for a point in one container.
 *
 * The rule is the one a midpoint-based sortable uses: an item owns the half of
 * its rect before its centre, so the insertion index is the first item whose
 * midpoint the point has not passed, or the container's length once it passed
 * all of them. Items are in visual order, which makes this identical to
 * counting the midpoints before the point.
 *
 * The index is expressed in the current item list (before the dragged item is
 * removed); applyBoardMove does the adjustment for a same-container move. An
 * empty container accepts the item at index 0, and a broken (NaN) measurement
 * is skipped rather than allowed to decide where an item lands.
 */
export function insertionFor(
  container: Container,
  point: Point,
  axis: Axis,
): Insertion {
  const items = container.items;
  if (items.length === 0) return { index: 0 };
  const coordinate = axis === "vertical" ? point.y : point.x;
  // A broken point cannot order items; 0 is the only insertion that cannot put
  // the item in the wrong half of a valid one.
  if (Number.isNaN(coordinate)) return { index: 0 };
  for (let position = 0; position < items.length; position += 1) {
    const item = items[position];
    if (item === undefined) continue;
    const middle = midpoint(item.rect, axis);
    if (Number.isNaN(middle)) continue;
    // Strictly less: a point exactly on a midpoint has not passed it, so it
    // inserts after that item, the same as a sortable list does.
    if (coordinate < middle) return { index: position };
  }
  return { index: items.length };
}

/**
 * The board move a point asks for, or undefined when it asks for none.
 *
 * Undefined covers both "no drag is active" and "the point is outside every
 * container". The caller keeps its previous target in the second case, which is
 * what stops a board from clearing its insertion line whenever the pointer
 * leaves the containers for one frame.
 *
 * A move within the active item's own container is reported with the same
 * container id on both sides: the caller can then treat every move the same way
 * and let applyBoardMove decide whether anything actually changes.
 */
export function moveAcrossContainers(
  state: BoardState,
  point: Point,
): BoardMove | undefined {
  const active = state.active;
  if (active === null) return undefined;
  const target = containerAt(state.containers, point);
  if (target === undefined) return undefined;
  const origin = locate(state.containers, active.id, active.containerId);
  if (origin === undefined) return undefined;
  const insertion = insertionFor(target, point, axisOf(target));
  return {
    from: { containerId: origin.container.id, index: origin.index },
    to: { containerId: target.id, index: insertion.index },
  };
}

/**
 * The containers after a move, or the same containers when the move cannot be
 * applied (an unknown destination, an item that is not on the board).
 *
 * The item is removed from its origin and inserted at the destination index; a
 * destination inside the same container is adjusted for that removal first, so
 * "move a from 0 to 2" inserts between b and c rather than after c. The origin
 * container is kept even when it is left empty: a board renders its containers
 * from this list, and a drop zone that disappears when emptied could never take
 * an item back. Ids never change and indices are renumbered to their positions.
 */
export function applyBoardMove(
  state: BoardState,
  move: BoardMove,
  itemId: string,
): readonly Container[] {
  const destination = state.containers.find(
    (container) => container.id === move.to.containerId,
  );
  if (destination === undefined) return state.containers;
  const origin = locate(state.containers, itemId, move.from.containerId);
  if (origin === undefined) return state.containers;
  const item = origin.container.items[origin.index];
  if (item === undefined) return state.containers;

  if (origin.container.id === destination.id) {
    const remaining = origin.container.items.filter(
      (_, index) => index !== origin.index,
    );
    // The destination index was measured while the item was still in the list;
    // removing it shifts every later slot one place left.
    const adjusted = move.to.index - (origin.index < move.to.index ? 1 : 0);
    const insertion = clampIndex(adjusted, remaining.length);
    const items = renumber([
      ...remaining.slice(0, insertion),
      item,
      ...remaining.slice(insertion),
    ]);
    return replaceItems(state.containers, origin.container.id, items);
  }

  const originItems = renumber(
    origin.container.items.filter((_, index) => index !== origin.index),
  );
  const insertion = clampIndex(move.to.index, destination.items.length);
  const destinationItems = renumber([
    ...destination.items.slice(0, insertion),
    item,
    ...destination.items.slice(insertion),
  ]);
  return state.containers.map((container) => {
    if (container.id === origin.container.id) {
      return { ...container, items: originItems };
    }
    if (container.id === destination.id) {
      return { ...container, items: destinationItems };
    }
    return container;
  });
}

/**
 * The axis a container's insertion indices run along.
 *
 * A board does not declare its containers' orientation, so it is read off the
 * items: the spread of their centres says which way the list runs. Comparing the
 * union box instead would call two wide, tall rows stacked vertically a
 * horizontal list, because that box is wider than the two rows are tall — the
 * distance between centres does not have that bias.
 *
 * With fewer than two items there is no spread to read, so the container's own
 * aspect is the fallback; a square container is treated as vertical, a decision
 * rather than a coin flip because a vertical board is the common one.
 */
export function axisOf(container: Container): Axis {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const item of container.items) {
    const { x, y, width, height } = item.rect;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!Number.isFinite(width) || !Number.isFinite(height)) continue;
    const centreX = x + width / 2;
    const centreY = y + height / 2;
    minX = Math.min(minX, centreX);
    maxX = Math.max(maxX, centreX);
    minY = Math.min(minY, centreY);
    maxY = Math.max(maxY, centreY);
  }
  if (minX !== Number.POSITIVE_INFINITY) {
    const spreadX = maxX - minX;
    const spreadY = maxY - minY;
    if (spreadY > spreadX) return "vertical";
    if (spreadX > spreadY) return "horizontal";
  }
  const rect = container.rect;
  return Math.abs(rect.height) >= Math.abs(rect.width) ? "vertical" : "horizontal";
}

/** The midpoint of a rect along an axis; negative sizes are normalised by it. */
function midpoint(rect: Rect, axis: Axis): number {
  return axis === "vertical" ? rect.y + rect.height / 2 : rect.x + rect.width / 2;
}

/**
 * An item's container and position, preferring the container the board says it
 * belongs to but falling back to a scan.
 *
 * The fallback matters because the active item's container is recorded when the
 * drag starts; a board that has already moved it once (a drop followed by
 * another drag without a re-render) still resolves it instead of losing it.
 */
function locate(
  containers: readonly Container[],
  itemId: string,
  preferredContainerId: string,
): { container: Container; index: number } | undefined {
  const preferred = containers.find(
    (container) => container.id === preferredContainerId,
  );
  if (preferred !== undefined) {
    const index = indexOfItem(preferred, itemId);
    if (index !== undefined) return { container: preferred, index };
  }
  for (const container of containers) {
    const index = indexOfItem(container, itemId);
    if (index !== undefined) return { container, index };
  }
  return undefined;
}

function indexOfItem(container: Container, itemId: string): number | undefined {
  for (let index = 0; index < container.items.length; index += 1) {
    if (container.items[index]?.id === itemId) return index;
  }
  return undefined;
}

/** Keeps an insertion index inside a list of the given length. */
function clampIndex(value: number, length: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(Math.trunc(value), 0), length);
}

/** Rewrites stale index fields; unchanged items keep their identities. */
function renumber(items: readonly ItemRect[]): readonly ItemRect[] {
  return items.map((item, index) =>
    item.index === index ? item : { ...item, index },
  );
}

/** Replaces one container's items, leaving every other container untouched. */
function replaceItems(
  containers: readonly Container[],
  id: string,
  items: readonly ItemRect[],
): readonly Container[] {
  return containers.map((container) =>
    container.id === id ? { ...container, items } : container,
  );
}
