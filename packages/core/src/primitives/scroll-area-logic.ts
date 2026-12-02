// The pure logic of the `scroll-area` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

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


/** Which axes scroll; it decides which bars exist. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

/** A scroll offset. This is what onScroll reports and scrollTo accepts. */
export interface ScrollPosition {
  readonly x: number;
  readonly y: number;
}

/** One axis. The internal spelling is the DOM's, so no mapping is needed. */

/**
 * What the bars are computed from. Read from the live element on every frame,
 * never accumulated: the browser owns the scroll position, so a cached copy
 * would drift the first time something else moved it.
 */


/** The bar geometry for one axis, in percentages of the track. */

/** The gesture the machine remembers. */





/** Reads a number the DOM reports as possibly absent or NaN in old engines. */

/** Percentages are written to four places: enough for a pixel, short in markup. */






