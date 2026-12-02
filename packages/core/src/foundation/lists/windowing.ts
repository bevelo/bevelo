// Windowing is a foundation module: which slice of a long list exists is the same
// arithmetic for a table, a chat transcript, a command palette and a picker, and
// the reference kit's virtualizer is that arithmetic wrapped around a measured DOM.
// What a component actually decides is a pure question — how many rows, how tall
// each one is, where the scroller is, how tall the viewport is — so it is asked
// here, with no element and no observer involved.
//
// `@bevelo/virtual` owns the other half (listening to scrolls, measuring rendered
// rows, anchoring); this module deliberately takes the per-index estimate directly
// instead of an accessor pair, because the domain it models is "a list whose rows
// have sizes", not "a list with a size cache". A caller with measured sizes passes
// `size: (index) => measured(index) ?? estimate(index)`.
//
// The window is [start, end), the half-open shape the rest of the kit uses, so
// `end - start` is how many rows a renderer creates and `offset` is the pixel
// position of the first one.

/** Extra rows above and below the viewport, so a fast scroll or a Tab press does
 * not show a gap. One by default: enough for a row that scrolls in mid-frame,
 * not enough to defeat the point of windowing. */
export const DEFAULT_OVERSCAN = 1;

/**
 * Everything the window depends on.
 * @experimental
 */
export interface ListWindowInput {
  /** Rows in the data set. A non-integer, negative or non-finite count is read as
   * the whole rows it names, so a failed fetch cannot ask for rows that do not
   * exist. */
  readonly count: number;
  /** The scroller's position, in pixels. Clamped to the scrollable range, because
   * a data shrink leaves the DOM reporting a position past the end. */
  readonly scroll: number;
  /** The scroller's visible size, in pixels. Zero before layout is ordinary: the
   * window then holds its first rows and the first real frame replaces them. */
  readonly viewport: number;
  /** A row's size in pixels, fixed or per index. A non-finite or negative size is
   * read as zero, so one broken estimate hides one row rather than the list. */
  readonly size: number | ((index: number) => number);
  /** Extra rows on each side; defaults to {@link DEFAULT_OVERSCAN}, and a value
   * that is not a positive number adds none. */
  readonly overscan?: number;
}

/**
 * The slice a renderer creates, and the arithmetic the rest of the list is laid
 * out with.
 * @experimental
 */
export interface ListWindow {
  /** First row to render. */
  readonly start: number;
  /** Exclusive: `end - start` rows are rendered. */
  readonly end: number;
  /** Pixel offset of `start` from the top of the list, for positioning rows. */
  readonly offset: number;
  /** Pixel size of the whole list, for the spacer that gives the scroller its
   * range. */
  readonly total: number;
}

/**
 * Where a row is put in the viewport when it is scrolled to.
 * @experimental
 */
export type ListAlign = "auto" | "start" | "center" | "end";

/** A whole number of rows; a broken count is no rows. */
function wholeRows(count: number): number {
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** A pixel length that can be laid out: non-finite and negative read as zero. */
function pixels(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** One row's size, from a fixed number or the per-index estimate. */
function sizeAt(input: ListWindowInput, index: number): number {
  return pixels(typeof input.size === "function" ? input.size(index) : input.size);
}

/**
 * The running total after each row: `ends[i]` is where row `i` starts, and
 * `ends[count]` is the list's height. Built once per call, which is O(n) — the
 * alternative, a caller-owned index, puts a mutable cache in a pure module and
 * makes "the first frame, before anything is measured" a special case. A component
 * windowing on every frame can build it once per data change and pass sizes that
 * do not change.
 */
function rowEnds(input: ListWindowInput, count: number): Float64Array {
  const ends = new Float64Array(count + 1);
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    running += sizeAt(input, index);
    ends[index + 1] = running;
  }
  return ends;
}

/** The first index whose row ends past `at` — i.e. the row under that pixel. */
function firstEndingAfter(ends: Float64Array, count: number, at: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((ends[middle + 1] ?? 0) <= at) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** The first index whose row starts at or past `at`. */
function firstStartingAtOrAfter(ends: Float64Array, count: number, at: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((ends[middle] ?? 0) < at) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

function overscanOf(input: ListWindowInput): number {
  const overscan = input.overscan ?? DEFAULT_OVERSCAN;
  return Number.isFinite(overscan) && overscan > 0 ? Math.floor(overscan) : 0;
}

/** The scroll position clamped to what the data allows. */
function scrollOf(input: ListWindowInput, total: number, viewport: number): number {
  return Math.min(pixels(input.scroll), Math.max(0, total - viewport));
}

/**
 * The rows to render for a scroll position, with overscan.
 *
 * A window always holds at least one row when the list has one, even with a
 * viewport of zero: the first frame happens before the element has a box, and
 * rendering nothing there makes the first paint flash empty. A scroll past the end
 * is clamped to the end rather than rendering nothing, which is the same first
 * frame arriving after a filter shrank the data.
 * @experimental
 */
export function listWindow(input: ListWindowInput): ListWindow {
  const count = wholeRows(input.count);
  if (count === 0) {
    return { start: 0, end: 0, offset: 0, total: 0 };
  }
  const ends = rowEnds(input, count);
  const total = ends[count] ?? 0;
  const viewport = pixels(input.viewport);
  const overscan = overscanOf(input);
  const scroll = scrollOf(input, total, viewport);
  let first = firstEndingAfter(ends, count, scroll);
  if (first >= count) {
    first = count - 1;
  }
  let end = firstStartingAtOrAfter(ends, count, scroll + viewport);
  if (end <= first) {
    end = first + 1;
  }
  const start = Math.max(0, first - overscan);
  return {
    start,
    end: Math.min(count, end + overscan),
    offset: ends[start] ?? 0,
    total,
  };
}

/**
 * The pixel position where a row starts, from the top of the whole list. Clamped
 * to the data: an index past the end answers the list's height, which is where a
 * "scroll to the row that was just appended" ends up.
 * @experimental
 */
export function offsetOfIndex(input: ListWindowInput, index: number): number {
  const count = wholeRows(input.count);
  if (count === 0) {
    return 0;
  }
  const ends = rowEnds(input, count);
  const at = Math.min(count - 1, Math.max(0, Math.floor(index)));
  return ends[at] ?? 0;
}

/**
 * The row under a pixel position, for a pointer or a scroll event that reports a
 * position rather than an index. A position past the end answers the last row;
 * one before the start answers the first.
 * @experimental
 */
export function indexAtOffset(input: ListWindowInput, offset: number): number {
  const count = wholeRows(input.count);
  if (count === 0) {
    return 0;
  }
  const ends = rowEnds(input, count);
  const total = ends[count] ?? 0;
  const at = Math.min(Math.max(pixels(offset), 0), Math.max(0, total - 1e-9));
  return Math.min(count - 1, firstEndingAfter(ends, count, at));
}

/**
 * The scroll position that brings a row into view, in one of four ways: the top of
 * the viewport, its bottom, its centre, or — for `auto` — only as far as it takes
 * to show the row that is already partly visible.
 *
 * The result is clamped to the scrollable range, so "scroll to the last row, at
 * the bottom" never asks for a position the scroller will silently correct.
 * `auto` is the default because it is what a keyboard moving the highlight wants:
 * the view should not jump when the next row is already on screen.
 * @experimental
 */
export function scrollToIndex(
  input: ListWindowInput,
  index: number,
  align: ListAlign = "auto",
): number {
  const count = wholeRows(input.count);
  if (count === 0) {
    return 0;
  }
  const ends = rowEnds(input, count);
  const total = ends[count] ?? 0;
  const viewport = pixels(input.viewport);
  const maxScroll = Math.max(0, total - viewport);
  const current = scrollOf(input, total, viewport);
  const at = Math.min(count - 1, Math.max(0, Math.floor(index)));
  const start = ends[at] ?? 0;
  const size = (ends[at + 1] ?? start) - start;
  let target = current;
  if (align === "start") {
    target = start;
  } else if (align === "end") {
    target = start + size - viewport;
  } else if (align === "center") {
    target = start + size / 2 - viewport / 2;
  } else if (start < current) {
    target = start;
  } else if (start + size > current + viewport) {
    target = start + size - viewport;
  }
  return Math.min(maxScroll, Math.max(0, target));
}
