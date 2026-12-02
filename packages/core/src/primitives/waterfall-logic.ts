// The pure logic of the `waterfall` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

// A waterfall (masonry) grid: items drop into whichever column is currently
// shortest, so a column of tall cards does not leave a hole under a short one.
//
// The placement maths is a pure function, `layoutWaterfall`, and the component is
// a rendering of its result. That split is what makes the interesting cases —
// ties, more columns than items, zero-height items, gaps — testable with plain
// numbers, and it is also why nothing here measures: an item's height is a prop,
// not something read from the DOM.
//
// Decisions:
//
// 1. Columns are equal shares of the container width, expressed as percentages,
//    so the layout follows a resize without measurement. `gap` is therefore the
//    *vertical* gap between stacked items; the horizontal gutter belongs to the
//    item slot's own padding, which is a stylesheet decision and cannot be
//    subtracted from a percentage without knowing the container's pixel width.
// 2. Items are absolutely positioned and a spacer under them carries the
//    content height. The root can then be a scroll container without a layout
//    pass, and a host can give it any height it likes.
// 3. `onVisibleChange` is driven by scroll, coalesced through an injected
//    scheduler, and only fired when the visible set actually changed. Reporting
//    on every frame of a scroll would turn a cheap callback into a render storm.
//    The root only scrolls when the host gives it a `height`; with the default
//    0 it grows to its content, which is the right default for a page section
//    and the wrong one for a panel that is meant to scroll itself.
// 4. Rows are listitems and they are the list's own children. The spacer that
//    carries the content height comes after them and is aria-hidden: a spacer
//    between the list and its items hides the items from the accessibility
//    tree. Positions are percentages/absolute, so every row carries
//    aria-setsize and a 1-based aria-posinset (it has no stable DOM sibling
//    order to infer the set from).
//
// Virtualisation is deliberately absent: this batch renders every item so the
// layout is inspectable and the visible-set callback has something real to
// report. Composing it with @bevelo/virtual later means replacing the item list
// with the window's slice and keeping `layoutWaterfall` as the position source;
// the two do not conflict, because both express position as absolute top/height.


/** One item's identity and measured height, in pixels. */
export interface WaterfallItem {
  readonly id: string;
  readonly height: number;
}

/** Where {@link layoutWaterfall} put an item. */
export interface WaterfallPlacement {
  readonly id: string;
  /** Zero-based column index, left to right. */
  readonly column: number;
  /** Distance from the container's top, in pixels. */
  readonly top: number;
  /** The item's height after normalisation, in pixels. */
  readonly height: number;
}

/** A finite item height, or 0 for anything a layout cannot use. */
function usableHeight(height: number): number {
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/** A finite positive gap, or 0. */
function usableGap(gap: number): number {
  return Number.isFinite(gap) && gap > 0 ? gap : 0;
}

/** The column count a layout actually uses: at least one, and a whole number. */
export function waterfallColumns(columns: number): number {
  return Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1;
}

/**
 * Places items into the shortest column, breaking ties to the leftmost.
 *
 * Ties go left because "shortest" is otherwise ambiguous and an arbitrary
 * tiebreak would make the same input render differently between runs. Items
 * keep their input order in the returned array, so a caller can zip host
 * children into placements without re-sorting.
 */
export function layoutWaterfall(
  items: readonly WaterfallItem[],
  columns: number,
  gap: number,
): WaterfallPlacement[] {
  const count = waterfallColumns(columns);
  const spacing = usableGap(gap);
  const bottoms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    bottoms.push(0);
  }
  const placements: WaterfallPlacement[] = [];
  for (const item of items) {
    let shortest = 0;
    for (let column = 1; column < count; column += 1) {
      const bottom = bottoms[column] ?? 0;
      if (bottom < (bottoms[shortest] ?? 0)) {
        shortest = column;
      }
    }
    const top = bottoms[shortest] ?? 0;
    const height = usableHeight(item.height);
    bottoms[shortest] = top + height + spacing;
    placements.push({ id: item.id, column: shortest, top, height });
  }
  return placements;
}

/** The height a container needs to show every placement, in pixels. */
export function waterfallContentHeight(placements: readonly WaterfallPlacement[]): number {
  let total = 0;
  for (const placement of placements) {
    total = Math.max(total, placement.top + placement.height);
  }
  return total;
}

/**
 * The ids whose boxes intersect the viewport window [scrollTop, +viewportHeight).
 *
 * An empty or negative viewport sees nothing; a null-height item at the window's
 * top edge still counts as visible because its box starts inside the window.
 */
export function visibleWaterfallItems(
  placements: readonly WaterfallPlacement[],
  scrollTop: number,
  viewportHeight: number,
): string[] {
  const top = Number.isFinite(scrollTop) ? scrollTop : 0;
  const height = Number.isFinite(viewportHeight) ? viewportHeight : 0;
  if (height <= 0) {
    return [];
  }
  const bottom = top + height;
  const visible: string[] = [];
  for (const placement of placements) {
    if (placement.top + placement.height > top && placement.top < bottom) {
      visible.push(placement.id);
    }
  }
  return visible;
}

