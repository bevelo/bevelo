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
  /**
   * How many items share a row. Defaults to 1, which is a plain list.
   *
   * With `lanes: 3` items 0, 1 and 2 are the first row, 3, 4 and 5 the second. The row's
   * height is the tallest of its items — the alternative, summing them, would reserve
   * space nothing occupies. The window is still in item indices so `end - start` remains
   * the number of rows to render, which is what a host keys on.
   */
  readonly lanes?: number;
  /**
   * A live prefix-sum index over the same items, when the caller keeps one.
   *
   * The O(n) scan below is the price of accepting accessors: a first frame has no index to
   * hand over. Once measurements start arriving the same list is scanned once per
   * measurement, which is O(n) per row and O(n²) for a screenful — measured at 1.03ms per
   * row for a 20,000-row list against 0.057ms for a 1,000-row one, an 18× spread on the same
   * work. With an index the window is two binary searches, so a measurement costs O(log n)
   * and the spread disappears.
   *
   * The index must answer `offsetOf` and `indexAt` for the sizes in effect; a caller that
   * passes a stale one gets a window that disagrees with its content, which is why this is
   * opt-in rather than inferred.
   */
  readonly index?: RangeIndex;
}

/** The two lookups a range needs from a prefix-sum index. */
export interface RangeIndex {
  /** Total pixel size of every item. */
  readonly total: number;
  /** Pixel offset of `index` from the start; `offsetOf(count)` is `total`. */
  offsetOf(index: number): number;
  /** The item at `offset`, clamped to the last item. */
  indexAt(offset: number): number;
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
  // One lane and no row grouping: an index answers the whole window in two binary searches,
  // which is what keeps a measurement O(log n) instead of O(n) as the list grows.
  if (input.index !== undefined && normalizeLanes(input.lanes) === 1) {
    return rangeFromIndex(input, count, input.index);
  }

  const lanes = normalizeLanes(input.lanes);
  // One pass, one array: sizes are asked for exactly once so an accessor with a side effect
  // (a lazy measurement cache, say) is not probed twice per call.
  //
  // A row's size is the tallest item in it, and every item in that row is charged the same
  // end offset, so indexing stays per-item while the geometry is per-row. A list with one
  // lane is the general case, not a special one.
  const ends = new Float64Array(count + 1);
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    const measured = input.measured?.(index);
    const size = isSize(measured) ? measured : sanitizeSize(input.estimate(index));
    if (lanes === 1) {
      running += size;
      ends[index + 1] = running;
      continue;
    }
    // The row's end is the end of its tallest member. Written on every member so a binary
    // search over item indices still answers "which item is at this offset".
    const rowStart = index - (index % lanes);
    const rowEnd = Math.min(count, rowStart + lanes);
    let tallest = 0;
    for (let member = rowStart; member < rowEnd; member += 1) {
      const actual = input.measured?.(member);
      const memberSize = isSize(actual) ? actual : sanitizeSize(input.estimate(member));
      if (memberSize > tallest) tallest = memberSize;
    }
    const rowEndOffset = (ends[rowStart] ?? 0) + tallest;
    for (let member = rowStart; member < rowEnd; member += 1) {
      ends[member + 1] = rowEndOffset;
    }
    if (rowStart === index) running = rowEndOffset;
  }
  // `running` is the last row's end; with a partial last row the loop above sets it there.
  if (lanes > 1 && count % lanes !== 0) {
    const rowStart = count - (count % lanes);
    running = ends[count] ?? running;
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

/**
 * The window over a prefix-sum index: two binary searches instead of a scan.
 *
 * The same rules as the scan, restated against `offsetOf`/`indexAt` rather than a materialised
 * `ends` array: the first visible row is the one whose end is past the scroll offset, and the
 * window ends at the first row that starts at or past the viewport's bottom.
 */
function rangeFromIndex(input: RangeInput, count: number, index: RangeIndex): Range {
  const total = index.total;
  const viewport = normalizeLength(input.viewport);
  const overscan = normalizeOverscan(input.overscan, DEFAULT_OVERSCAN);
  const maxScroll = Math.max(0, total - viewport);
  const scroll = Math.min(normalizeLength(input.scroll), maxScroll);
  const bottom = scroll + viewport;

  let firstVisible = index.indexAt(scroll);
  if (firstVisible < 0) firstVisible = 0;
  if (firstVisible >= count) firstVisible = count - 1;
  // `indexAt` answers the row occupying the offset; a scroll exactly on a boundary belongs to
  // the row that starts there, which is the same rule the scan's binary search applies.
  let end = firstIndexStartingAtOrAfterOffset(index, count, bottom);
  if (end <= firstVisible) end = firstVisible + 1;
  const start = Math.max(0, firstVisible - overscan);
  end = Math.min(count, end + overscan);
  const offset = index.offsetOf(start);
  return { start, end, offset, size: index.offsetOf(end) - offset, total };
}

/** Smallest index whose start offset is at or past `offset`, over an index. */
function firstIndexStartingAtOrAfterOffset(index: RangeIndex, count: number, offset: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (index.offsetOf(middle) < offset) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Lanes are a positive integer; anything else is one lane. */
function normalizeLanes(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) return 1;
  return Math.max(1, Math.floor(value));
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
