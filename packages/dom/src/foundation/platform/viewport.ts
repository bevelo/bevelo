// What the browser gives the page to draw in, as one value.
//
// Six numbers decide where a fixed overlay lands, how much of a sheet a phone
// actually shows and whether a measurement made now means what it did a moment
// ago: the layout viewport, the visual viewport the user is looking through, the
// pan between them, the pinch-zoom scale, the device pixel ratio and the safe area
// around a notch. Every component that reads them separately reads them at a
// different moment and disagrees with its neighbour — a popover placed from
// `innerWidth` while a sheet is placed from `visualViewport` sits half under the
// keyboard.
//
// The value is pure. The adapter that reads these numbers off a window lives in
// `dom.ts` and does nothing but hand them over; every rule about an unusable
// number (a NaN width from a detached iframe, a zoom of 0, a negative offset
// during Safari's rubber band) is decided here, where it can be tested.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** A width and a height in CSS pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A point in CSS pixels, in the coordinate space named by the function that
 * returns it. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Distances from four edges, in CSS pixels: a safe area, an overflow, a gutter. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** A rectangle in CSS pixels. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Everything a fixed overlay needs to know about the page it is pinned to.
 *
 * `layout` is the viewport the document is laid out in (`innerWidth`), `visual`
 * the part the user can see (the visual viewport, which the on-screen keyboard
 * and pinch-zoom shrink), and `offset` how far the visual viewport is panned
 * across the layout one. All three are in the same CSS-pixel space, so a rect
 * measured from `getBoundingClientRect` can be compared with them directly.
 * @experimental
 */
export interface ViewportMetrics {
  readonly layout: Size;
  readonly visual: Size;
  readonly offset: Point;
  readonly scale: number;
  readonly pixelRatio: number;
  readonly safeArea: Insets;
}

/**
 * The numbers as an adapter reads them, every one possibly unusable.
 *
 * The optional shape is the point: a window with no `visualViewport` (older
 * browsers, jsdom) supplies only the layout size, and a `document.hidden` iframe
 * supplies zeros. Making the adapter invent defaults would put one copy of the
 * default in the adapter and another in every component that distrusts it.
 * @experimental
 */
export interface ViewportSample {
  readonly layoutWidth?: number;
  readonly layoutHeight?: number;
  readonly visualWidth?: number;
  readonly visualHeight?: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly scale?: number;
  readonly pixelRatio?: number;
  readonly safeArea?: Partial<Insets>;
}

/** A length the page can draw in, or 0.
 *
 * Zero is the honest answer for an unusable one: a `display: none` iframe really
 * has no viewport, and clamping to 1px instead would let a solver place a popup in
 * a page that has no room. The alternative — propagating NaN — poisons every
 * comparison downstream, and the alternative — throwing — turns a hidden iframe
 * into a crash. */
function lengthOf(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/** A length that has no meaning at zero, so 0 means "not reported" and the
 * fallback is used. */
function lengthOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** An offset: any finite number, including a negative one. Safari reports a
 * negative `offsetTop` while its rubber band overshoots, and clamping it to 0
 * would make the content jump by the overshoot when the bounce settles. */
function offsetOf(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** A safe-area inset. Negative is not a thing the platform can mean, and a
 * fraction is: a 2x display draws a 47.5px home indicator as 95 device pixels. */
function insetOf(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The metrics a sample describes.
 *
 * A window without a visual viewport still has one in theory — the layout
 * viewport divided by the zoom — so a sample that reports a scale of 2 and no
 * visual size answers a visual viewport half the layout one. That is exactly what
 * a zoomed page looks like, and it is the rule that keeps the two sizes from
 * disagreeing when only one of them was read.
 * @experimental
 */
export function viewportMetrics(sample: ViewportSample): ViewportMetrics {
  const scale = lengthOr(sample.scale, 1);
  const layout = {
    width: lengthOf(sample.layoutWidth),
    height: lengthOf(sample.layoutHeight),
  };
  const visual = {
    width: lengthOr(sample.visualWidth, layout.width / scale),
    height: lengthOr(sample.visualHeight, layout.height / scale),
  };
  const pixelRatio = lengthOr(sample.pixelRatio, 1);
  const safeArea = sample.safeArea;
  return {
    layout,
    visual,
    offset: { x: offsetOf(sample.offsetX), y: offsetOf(sample.offsetY) },
    scale,
    pixelRatio,
    safeArea: {
      top: insetOf(safeArea?.top),
      right: insetOf(safeArea?.right),
      bottom: insetOf(safeArea?.bottom),
      left: insetOf(safeArea?.left),
    },
  };
}

/**
 * The part of the layout viewport the user can see, in layout coordinates.
 *
 * This is the rectangle an overlay must fit inside: not the layout viewport, which
 * extends under the on-screen keyboard, and not the window size, which is the same
 * number as the layout viewport only while nothing is zoomed.
 * @experimental
 */
export function visibleRect(metrics: ViewportMetrics): Rect {
  return {
    x: metrics.offset.x,
    y: metrics.offset.y,
    width: metrics.visual.width,
    height: metrics.visual.height,
  };
}

/**
 * How much of the layout viewport's bottom the user cannot see, in CSS pixels.
 *
 * The reference's `keyboardInset` is this number capped by a measured keyboard
 * height. The cap is not here because the keyboard's height is not in the metrics:
 * it is a difference between two measurements taken at different times (before
 * and after focus), which is history, and a value cannot hold history honestly.
 * A caller that measured a keyboard height caps this number itself.
 * @experimental
 */
export function coveredBottom(metrics: ViewportMetrics): number {
  return Math.max(0, metrics.layout.height - metrics.offset.y - metrics.visual.height);
}

/**
 * Whether the page is zoomed away from 1, in either direction.
 *
 * A pinch-out (scale below 1) is as much a zoom as a pinch-in, and the reason to
 * ask is the same: a fixed overlay sized from the layout viewport is wrong by the
 * factor. The tolerance absorbs the sub-percent jitter a trackpad pinch leaves
 * behind, which would otherwise make every measurement look new.
 * @experimental
 */
export function isZoomed(metrics: ViewportMetrics, tolerance = 0.01): boolean {
  return Math.abs(metrics.scale - 1) > tolerance;
}

/**
 * How much of a layout-space rectangle the user can see.
 *
 * `fraction` is the visible area over the whole area; a rectangle with no area (a
 * caret, a zero-width anchor) counts as fully visible when it is inside, because
 * the alternative — 0/0 — makes the one component that positions a caret
 * impossible to write. A rectangle that ended up with a NaN size is not visible:
 * a measurement that failed must not read as an element on screen.
 * @experimental
 */
export function onScreen(
  metrics: ViewportMetrics,
  rect: Rect,
): { readonly visible: boolean; readonly fraction: number } {
  const area = rect.width * rect.height;
  if (!Number.isFinite(area) || !Number.isFinite(rect.x) || !Number.isFinite(rect.y)) {
    return { visible: false, fraction: 0 };
  }
  const seen = visibleRect(metrics);
  const width = Math.max(
    0,
    Math.min(rect.x + rect.width, seen.x + seen.width) - Math.max(rect.x, seen.x),
  );
  const height = Math.max(
    0,
    Math.min(rect.y + rect.height, seen.y + seen.height) - Math.max(rect.y, seen.y),
  );
  if (area === 0) {
    const inside =
      rect.x >= seen.x &&
      rect.x <= seen.x + seen.width &&
      rect.y >= seen.y &&
      rect.y <= seen.y + seen.height;
    return { visible: inside, fraction: inside ? 1 : 0 };
  }
  const fraction = (width * height) / area;
  return { visible: width > 0 && height > 0, fraction: Math.min(1, fraction) };
}

/** The sub-pixel difference below which two measurements are the same
 * viewport. Half a CSS pixel is the smallest difference a 2x display can show as
 * a device pixel, and a fractional layout viewport moves by that much on every
 * scrollbar that appears. */
const SAME_PIXELS = 0.5;

/** The difference below which two ratios are the same zoom or the same pixel
 * ratio; these are not lengths, so a half-pixel tolerance would call a 1.5x
 * zoom equal to 1x. */
const SAME_RATIO = 1e-3;

function sameLength(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance;
}

/**
 * Whether two reads describe the same viewport, so an adapter can stay quiet.
 *
 * A resize listener fires for a scrollbar appearing, for a URL bar collapsing and
 * for a sub-pixel layout change nobody can see; notifying on those makes every
 * subscriber re-place itself for nothing. Lengths compare with a half-pixel
 * tolerance, the scale and the pixel ratio with a per-mille one.
 * @experimental
 */
export function sameViewport(a: ViewportMetrics, b: ViewportMetrics): boolean {
  return (
    sameLength(a.layout.width, b.layout.width, SAME_PIXELS) &&
    sameLength(a.layout.height, b.layout.height, SAME_PIXELS) &&
    sameLength(a.visual.width, b.visual.width, SAME_PIXELS) &&
    sameLength(a.visual.height, b.visual.height, SAME_PIXELS) &&
    sameLength(a.offset.x, b.offset.x, SAME_PIXELS) &&
    sameLength(a.offset.y, b.offset.y, SAME_PIXELS) &&
    sameLength(a.safeArea.top, b.safeArea.top, SAME_PIXELS) &&
    sameLength(a.safeArea.right, b.safeArea.right, SAME_PIXELS) &&
    sameLength(a.safeArea.bottom, b.safeArea.bottom, SAME_PIXELS) &&
    sameLength(a.safeArea.left, b.safeArea.left, SAME_PIXELS) &&
    sameLength(a.scale, b.scale, SAME_RATIO) &&
    sameLength(a.pixelRatio, b.pixelRatio, SAME_RATIO)
  );
}
