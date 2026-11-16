// Marquee (rectangle, lasso) selection: drag on empty space, and every item the
// rectangle touches is selected. The maths is two rectangles against a list of
// item rectangles, so it is pure — a pointer handler reads the boxes once when
// the drag starts and calls this on every move.
//
// The rejected alternative is hit-testing the document on every pointer move
// (`elementsFromPoint`). It measures the whole page per frame, it cannot answer
// "what would this rectangle select" for a test or a preview, and it silently
// includes whatever else happens to be under the pointer, like the scrollbar or
// an overlay.

/**
 * A point in the same space as the rectangles, usually the surface's own.
 * @experimental
 */
export interface MarqueePoint {
  /** Horizontal position. */
  readonly x: number;
  /** Vertical position. */
  readonly y: number;
}

/**
 * A box, in the same coordinate space as every other box it is compared with.
 * @experimental
 */
export interface SelectionRect {
  /** Left edge; must be no greater than `right`. */
  readonly left: number;
  /** Top edge; must be no greater than `bottom`. */
  readonly top: number;
  /** Right edge. */
  readonly right: number;
  /** Bottom edge. */
  readonly bottom: number;
}

/**
 * Whether a marquee selects what it touches or only what it encloses.
 * @experimental
 */
export type MarqueeMode =
  /** Every item the rectangle overlaps, by any positive area. The desktop's behaviour. */
  | "touch"
  /** Only items the rectangle fully encloses. A design canvas's behaviour. */
  | "contain";

/**
 * What `idsInMarquee` may be told about the selection it adds to.
 * @experimental
 */
export interface MarqueeOptions {
  /** How much of an item the rectangle must cover. Defaults to `touch`. */
  readonly mode?: MarqueeMode;
  /**
   * Keys already selected before the drag, which a Shift-drag keeps. They stay
   * at the front of the result, so dragging changes what is appended and never
   * reorders what the user already had.
   */
  readonly base?: readonly string[];
}

/**
 * One item's box, in the same space as the marquee.
 * @experimental
 */
export interface MarqueeItem {
  /** The item's key. */
  readonly id: string;
  /** Where the item sits. */
  readonly rect: SelectionRect;
}

/**
 * The rectangle two drag points make, whichever corner the drag started from.
 *
 * A NaN coordinate — a pointer event without coordinates, a drag that started
 * before layout — makes a rectangle that touches nothing, rather than one that
 * matches everything: a selection that fails must fail closed.
 * @experimental
 */
export function selectionRect(from: MarqueePoint, to: MarqueePoint): SelectionRect {
  return {
    left: Math.min(from.x, to.x),
    top: Math.min(from.y, to.y),
    right: Math.max(from.x, to.x),
    bottom: Math.max(from.y, to.y),
  };
}

/**
 * Whether two boxes overlap by a positive area.
 *
 * Edges that merely coincide do not count. The alternative — inclusive
 * comparison — selects a whole column of cards when the marquee's edge lines up
 * with the grid's gutter, which is a selection the user can see is wrong.
 * @experimental
 */
export function rectsTouch(a: SelectionRect, b: SelectionRect): boolean {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0;
}

/**
 * Whether one box encloses another, edges included.
 *
 * Edges count here, unlike `rectsTouch`: "the marquee covers the item" is true
 * when they share an edge, and a user who dragged to the item's own boundary
 * means to include it.
 * @experimental
 */
export function rectContains(outer: SelectionRect, inner: SelectionRect): boolean {
  return (
    inner.left >= outer.left &&
    inner.right <= outer.right &&
    inner.top >= outer.top &&
    inner.bottom <= outer.bottom
  );
}

/**
 * The keys a marquee selects, in item order, with the base selection kept in
 * front.
 *
 * The result is computed from the item list every time rather than accumulated
 * from the previous move: a rectangle dragged back over an item must deselect
 * it, and an accumulated list can only ever add.
 * @experimental
 */
export function idsInMarquee(
  marquee: SelectionRect,
  items: readonly MarqueeItem[],
  options: MarqueeOptions = {},
): string[] {
  const mode = options.mode ?? "touch";
  const picked = [...(options.base ?? [])];
  const seen = new Set(picked);
  for (const item of items) {
    const hit = mode === "contain" ? rectContains(marquee, item.rect) : rectsTouch(marquee, item.rect);
    if (!hit || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    picked.push(item.id);
  }
  return picked;
}
