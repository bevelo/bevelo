// A scroll area: the browser still scrolls, but the scrollbars are ours.
//
// Three decisions shape this file.
//
// 1. The viewport keeps "overflow: auto"; the component only *describes* the
//    scroll with its own bars. Rejected: translating content by hand, which
//    would lose native momentum scrolling, keyboard paging and find-in-page
//    staying in sync with the view. The native bars are hidden with
//    "scrollbar-width: none" so the custom ones are the only chrome.
// 2. Scroll events are coalesced through one scheduler frame, the same pattern
//    virtual-list uses. A burst of momentum events would otherwise rewrite the
//    bars per event; the frame reads the final position once.
// 3. The thumb is the interactive part of the bar: it carries
//    role="scrollbar", the tab stop, the drag machine and the keys. The track
//    is decoration. That is one focusable element per axis instead of two, and
//    the element a screen reader reports a value for is the one a pointer drags.
//    Both bars are always rendered; the axis the orientation excludes, and any
//    axis whose content fits, is hidden rather than removed.
// 4. The region itself is a tab stop only while an enabled axis overflows. A
//    scrollable region is focusable because a keyboard user needs to reach the
//    scroll keys; a region whose content fits answers those keys with no-ops,
//    so keeping tabindex=0 there adds a dead stop to the page's tab order.
//
// Internal module: not a public subpath.

/** Which axes scroll; it decides which bars exist. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

/** A scroll offset. This is what onScroll reports and scrollTo accepts. */
export interface ScrollPosition {
  readonly x: number;
  readonly y: number;
}

/** The measured offset and extents a scroll area's state carries. */
export interface ScrollAreaExtent {
  readonly x: number;
  readonly y: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
}

/** Whether the viewport sits at the start of both axes, and at the end of both (within a pixel). */
export function scrollAreaEdges(extent: Partial<ScrollAreaExtent>): { readonly atStart: boolean; readonly atEnd: boolean } {
  // A region not yet measured has no offsets; it reads as resting at zero.
  const at = (value: number | undefined): number => (value !== undefined && Number.isFinite(value) ? value : 0);
  const x = at(extent.x);
  const y = at(extent.y);
  const maxX = Math.max(0, at(extent.scrollWidth) - at(extent.clientWidth));
  const maxY = Math.max(0, at(extent.scrollHeight) - at(extent.clientHeight));
  return {
    atStart: x <= 0 && y <= 0,
    atEnd: x >= maxX - 1 && y >= maxY - 1,
  };
}

/** The controller every adapter's scroll area offers beside the primitive's api. */
export interface ScrollAreaControllerMethods {
  /** Whether the viewport is at the start of both axes. */
  isAtStart(): boolean;
  /** Whether the viewport is at the end of both axes. */
  isAtEnd(): boolean;
  /** Scrolls both axes back to zero. */
  scrollToStart(): void;
}

/**
 * The controller methods over a scroll area's api and its measured state;
 * `scrollToEnd` stays the primitive's own.
 */
export function scrollAreaControllerMethods(
  api: { scrollTo(position: Partial<ScrollPosition>): void },
  extent: () => Partial<ScrollAreaExtent>,
): ScrollAreaControllerMethods {
  return {
    isAtStart: () => scrollAreaEdges(extent()).atStart,
    isAtEnd: () => scrollAreaEdges(extent()).atEnd,
    scrollToStart: () => api.scrollTo({ x: 0, y: 0 }),
  };
}

