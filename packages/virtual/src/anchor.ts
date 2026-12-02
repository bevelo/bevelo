/**
 * @stable — follows semver.
 */
import type { SizeIndex } from "./measure";

/**
 * A point in a list, expressed relative to one item rather than to a scroll
 * offset: after a measurement or a prepend the item may move, but the point
 * inside it does not.
 */
export interface AnchorPoint {
  readonly index: number;
  /** Pixels from the top of the item to the viewport's top edge. */
  readonly offsetWithinItem: number;
}

/** A captured anchor: the item under the viewport's top edge and the point in it. */
export interface Anchor {
  readonly index: number;
  readonly offsetWithinItem: number;
}

/**
 * Captures the anchor before a layout change. Callers normally derive the point
 * from the current scroll (`scroll - index.offsetOf(i)`); a negative offset is
 * clamped to 0 because "above the top edge" cannot be visually preserved by
 * scrolling further up.
 */
export function anchorFor(point: AnchorPoint): Anchor {
  const index = Number.isFinite(point.index) && point.index > 0 ? Math.floor(point.index) : 0;
  const offsetWithinItem =
    Number.isFinite(point.offsetWithinItem) && point.offsetWithinItem > 0
      ? point.offsetWithinItem
      : 0;
  return { index, offsetWithinItem };
}

/**
 * The scroll offset that puts the anchor back where it was.
 *
 * `scrollAfter` is the offset the DOM (or the browser's scroll restoration) is
 * about to apply. It is the fallback when there is no layout to anchor into and
 * when the captured item no longer exists — in both cases the only honest
 * answer is "keep what the browser wants". Otherwise the anchored position wins,
 * which is the entire point: a measurement above the fold changes the prefix
 * sums and must move the scroll by the same amount, or the text under the user's
 * eyes shifts. Returning a delta instead was rejected because the caller would
 * have to remember the pre-change scroll and could apply it twice.
 *
 * The maximum scroll is not clamped here: this module does not know the viewport
 * height. The DOM layer sets `scrollTop`, which the browser clamps.
 *
 * The anchor is index-based, not identity-based: after a prepend the caller adds
 * the inserted count to `anchor.index` before reconciling. The alternative —
 * carrying an opaque item id — would force this pure module to know the data
 * model, and the caller already knows it.
 */
export function reconcileAnchor(anchor: Anchor, index: SizeIndex, scrollAfter: number): number {
  const fallback = Number.isFinite(scrollAfter) && scrollAfter > 0 ? scrollAfter : 0;
  if (index.count === 0) return fallback;
  if (anchor.index < 0 || anchor.index >= index.count) return fallback;

  const target = index.offsetOf(anchor.index) + anchor.offsetWithinItem;
  return Number.isFinite(target) && target > 0 ? target : 0;
}
