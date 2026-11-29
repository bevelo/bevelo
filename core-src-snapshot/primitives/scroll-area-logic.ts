// The pure logic of the `scroll-area` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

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
// @stable — follows semver.


/** Which axes scroll; it decides which bars exist. */
export type ScrollAreaOrientation = "vertical" | "horizontal" | "both";

/** A scroll offset. This is what onScroll reports and scrollTo accepts. */
export interface ScrollPosition {
  readonly x: number;
  readonly y: number;
}

/** One axis. The internal spelling is the DOM's, so no mapping is needed. */
type Axis = "x" | "y";

/**
 * What the bars are computed from. Read from the live element on every frame,
 * never accumulated: the browser owns the scroll position, so a cached copy
 * would drift the first time something else moved it.
 */
interface ScrollMetrics {
  readonly x: number;
  readonly y: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
}

const ZERO_METRICS: ScrollMetrics = {
  x: 0,
  y: 0,
  clientWidth: 0,
  clientHeight: 0,
  scrollWidth: 0,
  scrollHeight: 0,
};

/** The bar geometry for one axis, in percentages of the track. */
interface BarGeometry {
  /** Whether the content overflows this axis at all. */
  readonly visible: boolean;
  /** Thumb offset from the start of the track, in percent. */
  readonly offset: number;
  /** Thumb length, in percent of the track. */
  readonly size: number;
  /** Pixels the viewport can still travel. */
  readonly max: number;
  /** Current offset in pixels. */
  readonly scroll: number;
}

/** The gesture the machine remembers. */
interface DragState {
  readonly axis: Axis;
  readonly pointerId: number;
  /** Pointer coordinate, in the axis' units, at the press. */
  readonly pointer: number;
  /** Scroll offset at the press. */
  readonly scroll: number;
  /** Track length in pixels. */
  readonly track: number;
  /** Thumb length in pixels. */
  readonly thumb: number;
}

interface ScrollAreaContext {
  readonly drag: DragState | undefined;
}

interface ScrollAreaEvents {
  start: DragState;
  move: { readonly pointer: number };
  end: undefined;
  cancel: undefined;
}

type ScrollStates = "idle" | "dragging";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Reads a number the DOM reports as possibly absent or NaN in old engines. */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Percentages are written to four places: enough for a pixel, short in markup. */
function percent(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function axesFor(orientation: ScrollAreaOrientation): readonly Axis[] {
  if (orientation === "vertical") return ["y"];
  if (orientation === "horizontal") return ["x"];
  return ["x", "y"];
}

function axisName(axis: Axis): "horizontal" | "vertical" {
  return axis === "x" ? "horizontal" : "vertical";
}

function readMetrics(element: HTMLElement): ScrollMetrics {
  return {
    x: finite(element.scrollLeft),
    y: finite(element.scrollTop),
    clientWidth: finite(element.clientWidth),
    clientHeight: finite(element.clientHeight),
    scrollWidth: finite(element.scrollWidth),
    scrollHeight: finite(element.scrollHeight),
  };
}

function sameMetrics(previous: ScrollMetrics, next: ScrollMetrics): boolean {
  return (
    previous.x === next.x &&
    previous.y === next.y &&
    previous.clientWidth === next.clientWidth &&
    previous.clientHeight === next.clientHeight &&
    previous.scrollWidth === next.scrollWidth &&
    previous.scrollHeight === next.scrollHeight
  );
}

function geometryOf(metrics: ScrollMetrics, axis: Axis): BarGeometry {
  const client = axis === "y" ? metrics.clientHeight : metrics.clientWidth;
  const content = axis === "y" ? metrics.scrollHeight : metrics.scrollWidth;
  const scroll = axis === "y" ? metrics.y : metrics.x;
  const max = Math.max(0, content - client);
  // A viewport with no content (or a browser that reports no box yet) shows a
  // full-length thumb rather than a zero-length one: a thumb of 0% is invisible
  // and a bar that appears empty is worse than a bar that is simply disabled.
  const size = content > 0 ? clamp((client / content) * 100, 0, 100) : 100;
  const offset = max > 0 ? (scroll / max) * (100 - size) : 0;
  return {
    visible: max > 0,
    offset: percent(offset),
    size: percent(size),
    max,
    scroll,
  };
}

