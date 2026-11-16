/**
 * @stable
 */
import { normalizeCount, normalizeLength, normalizeOverscan, sanitizeSize, isSize } from "./sizes";

/** How many extra items to render on each side of the viewport. */
export const DEFAULT_OVERSCAN = 1;

/**
 * Everything the range math needs. It takes accessors instead of a prepared
 * index so a first frame — before anything has been measured — is exactly as
 * valid as a later one: unknown sizes fall through to `estimate`.
 */
export interface RangeInput {
  readonly count: number;
  /** Current scroll offset of the scroller, in pixels. */
  readonly scroll: number;
  /** Visible height of the scroller, in pixels. */
  readonly viewport: number;
  /** Extra items above and below the visible window; defaults to {@link DEFAULT_OVERSCAN}. */
  readonly overscan?: number;
  /** Size for an item that has not been measured yet. Called once per item per compute. */
  readonly estimate: (index: number) => number;
  /** Measured size, or `undefined` when the item is still estimated. */
  readonly measured?: (index: number) => number | undefined;
}

/**
 * The window to render, in logical indices and pixels. `end` is exclusive, and
 * `offset` is the absolute pixel offset of `start` — the translate to put on
 * the first rendered item so the window lands where the scroll position says.
 */
export interface Range {
  readonly start: number;
  /** Exclusive: `end - start` items are rendered. */
  readonly end: number;
  /** Prefix-sum offset of `start` in pixels; the translate for the first item. */
  readonly offset: number;
  /** Pixel size of the rendered window, i.e. `offsetOf(end) - offsetOf(start)`. */
  readonly size: number;
  /** Pixel size of the whole list. */
  readonly total: number;
}

/**
 * Computes the render window for a scroll position.
 *
 * Construction is O(n): the input hands us accessors, not a prefix sum, so the
 * call must materialise one before it can binary search. The lookups themselves
 * are O(log n) — two binary searches over the prefix sums, never a scan. The
 * alternative (require a caller-owned {@link SizeIndex}) was rejected because a
 * first render has no index to hand over, and that is exactly the frame this
 * function exists to get right.
 */
export function computeRange(input: RangeInput): Range {
  const count = normalizeCount(input.count);
  if (count === 0) {
    return { start: 0, end: 0, offset: 0, size: 0, total: 0 };
  }

  // One pass, one array: sizes are asked for exactly once so an accessor with a
  // side effect (a lazy measurement cache, say) is not probed twice per call.
  const ends = new Float64Array(count + 1);
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    const measured = input.measured?.(index);
    const size = isSize(measured) ? measured : sanitizeSize(input.estimate(index));
    running += size;
    ends[index + 1] = running;
  }

  const total = running;
  const viewport = normalizeLength(input.viewport);
  const overscan = normalizeOverscan(input.overscan, DEFAULT_OVERSCAN);

  // A browser clamps scrollTop to the scrollable range; a data shrink leaves the
  // DOM saying 900 while the list is only 500 tall. Clamping here means the
  // range never starts past the last item — the alternative was rendering an
  // empty window until the browser fired a corrected scroll event.
  const maxScroll = Math.max(0, total - viewport);
  const scroll = Math.min(normalizeLength(input.scroll), maxScroll);

  let firstVisible = firstIndexEndingAfter(ends, count, scroll);
  // Only reachable with scroll === total (viewport 0 at the very end, or a
  // measurement that shrank the list between the scroll event and this call).
  // Rendering the last item beats rendering nothing.
  if (firstVisible >= count) firstVisible = count - 1;

  // Items intersecting the viewport are those whose top is below the bottom
  // edge: end is the first item that starts at or after scroll + viewport.
  let end = firstIndexStartingAtOrAfter(ends, count, scroll + viewport);
  if (end <= firstVisible) end = firstVisible + 1;

  const start = Math.max(0, firstVisible - overscan);
  end = Math.min(count, end + overscan);

  const offset = prefixAt(ends, start);
  return { start, end, offset, size: prefixAt(ends, end) - offset, total };
}

function prefixAt(ends: Float64Array, index: number): number {
  return ends[index] ?? 0;
}

/** Smallest `index` in `[0, count]` whose end (prefix of index + 1) is past `offset`. */
function firstIndexEndingAfter(ends: Float64Array, count: number, offset: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (prefixAt(ends, middle + 1) <= offset) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Smallest `index` in `[0, count]` whose start is at or past `offset`. */
function firstIndexStartingAtOrAfter(ends: Float64Array, count: number, offset: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (prefixAt(ends, middle) < offset) low = middle + 1;
    else high = middle;
  }
  return low;
}
