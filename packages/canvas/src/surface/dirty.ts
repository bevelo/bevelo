// The rectangles a canvas has to repaint: a batch of dirty areas, clipped to the
// surface, that collapses when there are too many of them to be worth their
// bookkeeping.
//
// A repaint is not free even when the area is small — the context's clip and the
// compositor's damage tracking cost more per rectangle than the pixels usually
// do — so a batch that accumulated hundreds of stamp-sized rects is slower than
// one big union. Four is the default: few enough that a normal edit is one or two rects, many enough that a
// drag's trail becomes a union instead of a list.
//
// Two decisions that a caller can observe:
//
// 1. A rect that does not overlap the surface is dropped, and one that partly
//    overlaps is clipped. A batch never describes pixels the surface does not
//    have, so a caller can turn its rects into backing-store rectangles without
//    a second clamp.
// 2. `markDirty` returns the same batch object when nothing changed. Callers
//    compare identity to skip a render, which is why the batch is a value and
//    not a mutable accumulator: a "nothing happened" frame costs no allocation
//    and no patch.
//
// The everything-changed case is a flag rather than a full-surface rectangle:
// a resize, a theme switch or a font load repaints all of it, and inventing a
// rect for it would make a caller treat a special case as an ordinary one.
//
// @experimental — may change in any minor release.

import type { Rect } from "@bevelo/runtime";

/** What is waiting to be repainted. */
export interface DirtyBatch {
  /** The surface, in world or CSS units — the caller's; nothing outside it can
   * be dirty. */
  readonly clip: Rect;
  /** The dirty rectangles, each already clipped to `clip`. Empty is a clean
   * frame, and also what `all` leaves behind. */
  readonly rects: readonly Rect[];
  /** Whether the whole surface is dirty. */
  readonly all: boolean;
  /** The most rectangles the batch keeps before collapsing; at least 1. */
  readonly maxRects: number;
}

/** How many rects a batch keeps before it collapses to their union.
 * @defaultValue 4 */
export const DEFAULT_DIRTY_RECTS = 4;

/** How a batch is built. */
export interface DirtyOptions {
  /** The most rectangles kept before collapsing. A value below 1 is read as 1;
   * a broken one keeps the default. */
  readonly maxRects?: number;
}

function usableSide(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The box with unusable numbers read as empty, so a batch always has a clip a
 * comparison and an intersection can use. */
function usableRect(rect: Rect): Rect {
  return {
    x: Number.isFinite(rect.x) ? rect.x : 0,
    y: Number.isFinite(rect.y) ? rect.y : 0,
    width: usableSide(rect.width),
    height: usableSide(rect.height),
  };
}

function isEmptyRect(rect: Rect): boolean {
  return rect.width <= 0 || rect.height <= 0;
}

/** Whether a caller's rect is a number a painter can use. A rect with a broken
 * number is dropped, not repaired: repairing it would repaint an area the caller
 * did not name. */
function isUsableRect(rect: Rect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height)
  );
}

function rectCount(maxRects: number | undefined): number {
  if (maxRects === undefined || !Number.isFinite(maxRects)) {
    return DEFAULT_DIRTY_RECTS;
  }
  return Math.max(1, Math.floor(maxRects));
}

/** The smallest box containing both boxes. */
export function unionRect(a: Rect, b: Rect): Rect {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The overlap of two boxes, or undefined when they do not overlap.
 *
 * Boxes that merely touch share no pixels, so their intersection is undefined
 * rather than a zero-width rect; a caller that keeps zero-width rects in a batch
 * would issue an empty draw call per frame.
 */
export function intersectRects(a: Rect, b: Rect): Rect | undefined {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) {
    return undefined;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** An empty batch for a surface. */
export function dirtyBatch(clip: Rect, options?: DirtyOptions): DirtyBatch {
  return { clip: usableRect(clip), rects: [], all: false, maxRects: rectCount(options?.maxRects) };
}

/** Whether a batch has anything to paint. */
export function isDirty(batch: DirtyBatch): boolean {
  return batch.all || batch.rects.length > 0;
}

/**
 * The batch with one more dirty area.
 *
 * A rect outside the clip is dropped; a rect that overlaps it is clipped. A rect
 * an existing dirty rect already covers changes nothing, and a rect that covers
 * existing ones replaces them — repainting the larger area repaints the smaller,
 * so keeping both would pay twice for the shared pixels.
 */
export function markDirty(batch: DirtyBatch, rect: Rect): DirtyBatch {
  if (batch.all || isEmptyRect(batch.clip) || !isUsableRect(rect)) {
    return batch;
  }
  const clip = batch.clip;
  const cl = Math.max(clip.x, rect.x);
  const ct = Math.max(clip.y, rect.y);
  const cr = Math.min(clip.x + clip.width, rect.x + rect.width);
  const cb = Math.min(clip.y + clip.height, rect.y + rect.height);
  if (cr <= cl || cb <= ct) {
    return batch;
  }
  const cw = cr - cl;
  const ch = cb - ct;
  const rects = batch.rects;
  const len = rects.length;

  if (len === 0) {
    return { clip, rects: [{ x: cl, y: ct, width: cw, height: ch }], all: false, maxRects: batch.maxRects };
  }

  let kept: Rect[] | undefined;
  for (let i = 0; i < len; i += 1) {
    const existing = rects[i]!;
    if (cl >= existing.x && ct >= existing.y && cr <= existing.x + existing.width && cb <= existing.y + existing.height) {
      return batch;
    }
    if (existing.x >= cl && existing.y >= ct && existing.x + existing.width <= cr && existing.y + existing.height <= cb) {
      if (kept === undefined) {
        kept = rects.slice(0, i);
      }
      continue;
    }
    if (kept !== undefined) {
      kept.push(existing);
    }
  }

  if (kept !== undefined) {
    kept.push({ x: cl, y: ct, width: cw, height: ch });
    return { clip, rects: kept, all: false, maxRects: batch.maxRects };
  }
  if (len < batch.maxRects) {
    const next = rects.slice();
    next.push({ x: cl, y: ct, width: cw, height: ch });
    return { clip, rects: next, all: false, maxRects: batch.maxRects };
  }
  // Collapsing keeps the batch small at the cost of painting some clean pixels:
  // one union is cheaper than the clip state each extra rect costs.
  let left = cl;
  let top = ct;
  let right = cr;
  let bottom = cb;
  for (let i = 0; i < len; i += 1) {
    const existing = rects[i]!;
    if (existing.x < left) left = existing.x;
    if (existing.y < top) top = existing.y;
    const exRight = existing.x + existing.width;
    const exBottom = existing.y + existing.height;
    if (exRight > right) right = exRight;
    if (exBottom > bottom) bottom = exBottom;
  }
  return { clip, rects: [{ x: left, y: top, width: right - left, height: bottom - top }], all: false, maxRects: batch.maxRects };
}

/** The batch with the whole surface marked. */
export function markEverythingDirty(batch: DirtyBatch): DirtyBatch {
  if (batch.all) {
    return batch;
  }
  return { clip: batch.clip, rects: [], all: true, maxRects: batch.maxRects };
}

/**
 * The rectangles to repaint this frame: the clip alone when everything is dirty,
 * otherwise the accumulated ones. The returned array is the batch's own and must
 * not be mutated.
 */
export function dirtyRects(batch: DirtyBatch): readonly Rect[] {
  if (!batch.all) {
    return batch.rects;
  }
  return isEmptyRect(batch.clip) ? [] : [batch.clip];
}

/**
 * A box grown outward to whole units.
 *
 * Dirty rects are usually in CSS or world units, while a bitmap is clipped in
 * whole pixels, and rounding inward leaves a row or column of the previous frame
 * beside the repaint. Rounding outward costs at most one pixel per side.
 */
export function outwardRect(rect: Rect): Rect {
  const left = Math.floor(rect.x);
  const top = Math.floor(rect.y);
  const right = Math.ceil(rect.x + rect.width);
  const bottom = Math.ceil(rect.y + rect.height);
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}