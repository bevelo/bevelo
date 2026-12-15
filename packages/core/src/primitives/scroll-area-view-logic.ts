// The decisions a scroll area makes, as pure functions of plain numbers, so
// they are unit tested without a DOM. ../bindings/scroll-area-view measures
// the page and calls these.
//
// Internal module: not a public subpath.

/** When a scroll area shows its scrollbars. */
export type ScrollAreaType = "auto" | "always" | "scroll" | "hover";

export type ScrollAxis = "x" | "y";

/** One axis of the viewport: where it is and how far it can go. */
export interface AxisMetrics {
  /** Distance scrolled from the start edge. Right to left it is already positive. */
  position: number;
  /** The visible length. */
  client: number;
  /** The whole scrollable length. */
  scroll: number;
}

/**
 * Scroll positions are fractional on dense screens while scroll sizes are
 * rounded, so an edge within a pixel counts as reached.
 */
export const EDGE_TOLERANCE = 1;

/** Thumbs never shrink below this, so they stay easy to grab on long content. */
export const MIN_THUMB_SIZE = 16;

/** A track press pages by this much of the viewport, keeping a little of the last page in view. */
const PAGE_FRACTION = 0.875;

/**
 * The axis start and end refer to: the vertical one, or the horizontal one
 * when only that overflows, like a carousel.
 */
export function mainAxis({ overflowX, overflowY }: { overflowX: boolean; overflowY: boolean }): ScrollAxis {
  return overflowX && !overflowY ? "x" : "y";
}

export function maxScroll({ client, scroll }: AxisMetrics): number {
  return Math.max(0, scroll - client);
}

export function overflows(metrics: AxisMetrics): boolean {
  return maxScroll(metrics) >= EDGE_TOLERANCE;
}

/** The position clamped to the scrollable range. Safari's rubber band goes past both ends. */
function clampedPosition(metrics: AxisMetrics): number {
  return Math.min(Math.max(metrics.position, 0), maxScroll(metrics));
}

/** How far the content reaches past each edge, and how far along the scroll is, from 0 to 1. */
export function edgesOf(metrics: AxisMetrics): {
  before: number;
  after: number;
  atStart: boolean;
  atEnd: boolean;
  progress: number;
} {
  const max = maxScroll(metrics);
  const position = clampedPosition(metrics);
  const fits = max < EDGE_TOLERANCE;
  const before = fits ? 0 : position;
  const after = fits ? 0 : max - position;
  return {
    before,
    after,
    atStart: before < EDGE_TOLERANCE,
    atEnd: after < EDGE_TOLERANCE,
    progress: fits ? 0 : position / max,
  };
}

/** The thumb's length and its offset from the start of the track, in pixels. */
export function thumbGeometry(metrics: AxisMetrics, track: number): { size: number; offset: number } {
  if (track <= 0 || metrics.scroll <= 0) {
    return { size: 0, offset: 0 };
  }
  const size = Math.min(track, Math.max(MIN_THUMB_SIZE, (track * metrics.client) / metrics.scroll));
  const max = maxScroll(metrics);
  const offset = max <= 0 ? 0 : ((track - size) * clampedPosition(metrics)) / max;
  return { size, offset };
}

/** The scroll position for a thumb dragged `delta` pixels along a track, from where the drag started. */
export function draggedPosition(start: number, delta: number, metrics: AxisMetrics, track: number): number {
  const travel = track - thumbGeometry(metrics, track).size;
  // A thumb as long as its track cannot move, and dividing by zero would jump.
  if (travel <= 0) {
    return start;
  }
  const max = maxScroll(metrics);
  return Math.min(Math.max(start + (delta / travel) * max, 0), max);
}

/** The scroll position that centers the thumb on a point of the track. */
export function positionAt(point: number, metrics: AxisMetrics, track: number): number {
  const { size } = thumbGeometry(metrics, track);
  const travel = track - size;
  if (travel <= 0) {
    return 0;
  }
  const ratio = Math.min(Math.max((point - size / 2) / travel, 0), 1);
  return ratio * maxScroll(metrics);
}

/**
 * Which way a press on the track pages: toward the start (-1), toward the end
 * (1), or not at all once the thumb is under the pointer (0). `point` is along
 * the track, from its start.
 */
export function pageDirection(point: number, thumb: { size: number; offset: number }): -1 | 0 | 1 {
  if (point < thumb.offset) {
    return -1;
  }
  if (point > thumb.offset + thumb.size) {
    return 1;
  }
  return 0;
}

/** One page, for a viewport this long. */
export function pageLength(client: number): number {
  return Math.max(1, Math.round(client * PAGE_FRACTION));
}

/**
 * A wheel delta in pixels. Firefox reports mouse wheels in lines and some
 * devices in pages, so a wheel forwarded from a scrollbar scrolls as far as it
 * would over the content.
 */
export function wheelPixels(delta: number, mode: number, lineHeight: number, page: number): number {
  if (mode === 1) {
    return delta * lineHeight;
  }
  if (mode === 2) {
    return delta * page;
  }
  return delta;
}

/** What a scrollbar's visibility weighs. */
export interface ScrollbarSignals {
  readonly overflow: boolean;
  readonly hovering: boolean;
  readonly scrolling: boolean;
  readonly dragging: boolean;
}

/**
 * Whether a scrollbar should show now, before the hide delay: "always" even
 * without overflow, "auto" whenever there is overflow, "scroll" while
 * scrolling, and "hover" while the pointer is over the scroll area too.
 */
export function scrollbarShown(type: ScrollAreaType, signals: ScrollbarSignals): boolean {
  if (type === "always") {
    return true;
  }
  if (!signals.overflow) {
    return false;
  }
  if (type === "auto" || signals.dragging || signals.scrolling) {
    return true;
  }
  return type === "hover" && signals.hovering;
}

/**
 * Whether a scroll area sticking to the end still follows it after the
 * viewport scrolled by `delta` (positive toward the end). Moving away from the
 * end lets go, whatever moved it; reaching the end while moving toward it
 * follows again. Growth scrolls nothing toward the start and changes nothing.
 */
export function followsEnd(following: boolean, scroll: { delta: number; after: number }): boolean {
  const atEnd = scroll.after < EDGE_TOLERANCE;
  if (following) {
    return atEnd || scroll.delta >= 0;
  }
  return atEnd && scroll.delta > 0;
}

const STARTWARD_KEYS = /* @__PURE__ */ new Set(["ArrowUp", "PageUp", "Home"]);

/**
 * Whether a key pressed in the viewport asks to scroll toward the start, which
 * lets go of the end. Not in a text field, where the keys move the caret.
 */
export function scrollsTowardStart(key: string, shiftKey: boolean, editing: boolean): boolean {
  if (editing) {
    return false;
  }
  return STARTWARD_KEYS.has(key) || (key === " " && shiftKey);
}
