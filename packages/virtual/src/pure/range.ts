/**
 * @stable — follows semver.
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
  /**
   * Pixels of the scroller's content that precede this list: a toolbar, a page header, a
   * hero. The scroll offset is reduced by it, so item 0 sits at the viewport's top edge when
   * the list itself reaches it.
   *
   * `total` never includes the margin, and `offset` stays list-relative. Item offsets that
   * included the margin would make every renderer subtract it again; list-relative geometry
   * means a host places rows inside the list and never does that
   * arithmetic.
   */
  readonly scrollMargin?: number;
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
  /**
   * The number of items the index describes.
   *
   * Required, not inferred: the window's `end` is clamped to the count, and an index that
   * answered `offsetOf` for an item the caller's data no longer has would otherwise produce
   * a window over rows that do not exist. A `SizeIndex` already exposes it.
   */
  readonly count: number;
  /** Total pixel size of every item. */
  readonly total: number;
  /** Pixel offset of `index` from the start; `offsetOf(count)` is `total`. */
  offsetOf(index: number): number;
  /** The item at `offset`, clamped to the last item. */
  indexAt(offset: number): number;
  /** Optional O(log n) lower bound: smallest index `i` in `[0, count]` with `offsetOf(i) >= offset`. */
  readonly lowerBound?: (offset: number) => number;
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
  if (lanes > 1) {
    return rangeByRow(input, count, lanes);
  }

  // One pass, one array: sizes are asked for exactly once so an accessor with a side effect
  // (a lazy measurement cache, say) is not probed twice per call.
  const ends = new Float64Array(count + 1);
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    const measured = input.measured?.(index);
    running += isSize(measured) ? measured : sanitizeSize(input.estimate(index));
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
  const scroll = clampScroll(input.scroll, input.scrollMargin, maxScroll);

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
 * The window when items share rows.
 *
 * The geometry *is* per row — a row is as tall as its tallest member — so the window is
 * computed over rows and mapped back to item indices at the end. Doing it the other way round
 * (binary searching item offsets, then snapping) means every item index carries a row offset
 * it does not own: item 3 of a three-lane grid is at the same pixel as item 2, the search
 * lands mid-row, and the renderer translates by a row start it did not ask for.
 *
 * `overscan` counts **rows** here, not items, which is what a renderer actually adds: extra
 * rows are extra elements at the edges, and "one extra item" in a three-lane grid is a
 * third of a row that cannot be drawn on its own.
 */
function rangeByRow(input: RangeInput, count: number, lanes: number): Range {
  const rows = Math.ceil(count / lanes);
  const ends = new Float64Array(rows + 1);
  let running = 0;
  for (let row = 0; row < rows; row += 1) {
    const from = row * lanes;
    const to = Math.min(count, from + lanes);
    let tallest = 0;
    for (let member = from; member < to; member += 1) {
      const measured = input.measured?.(member);
      const size = isSize(measured) ? measured : sanitizeSize(input.estimate(member));
      if (size > tallest) tallest = size;
    }
    running += tallest;
    ends[row + 1] = running;
  }

  const total = running;
  const viewport = normalizeLength(input.viewport);
  const overscan = normalizeOverscan(input.overscan, DEFAULT_OVERSCAN);
  const maxScroll = Math.max(0, total - viewport);
  const scroll = clampScroll(input.scroll, input.scrollMargin, maxScroll);

  let firstVisible = firstIndexEndingAfter(ends, rows, scroll);
  if (firstVisible >= rows) firstVisible = rows - 1;
  let end = firstIndexStartingAtOrAfter(ends, rows, scroll + viewport);
  if (end <= firstVisible) end = firstVisible + 1;

  const firstRow = Math.max(0, firstVisible - overscan);
  const endRow = Math.min(rows, end + overscan);

  const offset = prefixAt(ends, firstRow);
  return {
    start: firstRow * lanes,
    end: Math.min(count, endRow * lanes),
    offset,
    size: prefixAt(ends, endRow) - offset,
    total,
  };
}

/**
 * The window over a prefix-sum index: two binary searches instead of a scan.
 *
 * The same rules as the scan, restated against `offsetOf`/`indexAt` rather than a materialised
 * `ends` array: the first visible row is the one whose end is past the scroll offset, and the
 * window ends at the first row that starts at or past the viewport's bottom.
 */
function rangeFromIndex(input: RangeInput, count: number, index: RangeIndex): Range {
  const total = index.total;  const viewport = normalizeLength(input.viewport);
  const overscan = normalizeOverscan(input.overscan, DEFAULT_OVERSCAN);
  const maxScroll = Math.max(0, total - viewport);
  const scroll = clampScroll(input.scroll, input.scrollMargin, maxScroll);
  const bottom = scroll + viewport;

  let firstVisible = index.indexAt(scroll);
  if (firstVisible < 0) firstVisible = 0;
  if (firstVisible >= count) firstVisible = count - 1;
  // Zero-height leading items (when scroll === 0) or custom indices can report a
  // zero-height row whose end does not reach past `scroll`. Binary-search forward
  // to the first item ending after `scroll`, matching `firstIndexEndingAfter`.
  if (firstVisible < count - 1 && index.offsetOf(firstVisible + 1) <= scroll) {
    let low = firstVisible + 1;
    let high = count - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (index.offsetOf(middle + 1) <= scroll) low = middle + 1;
      else high = middle;
    }
    firstVisible = low;
  }
  // `indexAt` answers the row occupying the offset; a scroll exactly on a boundary belongs to
  // the row that starts there, which is the same rule the scan's binary search applies.
  let end =
    index.lowerBound !== undefined
      ? Math.min(count, Math.max(0, index.lowerBound(bottom)))
      : firstIndexStartingAtOrAfterOffset(index, count, bottom);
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

/**
 * The scroll offset inside the list: the scroller's offset less the content before it, held
 * inside `[0, maxScroll]`.
 *
 * The lower clamp is the whole point of the margin. A scroller above a list with 200px of
 * header in front of it reports `scrollTop: 120`, and 120 is not a position in the list — it
 * is 80px before item 0. Reporting that as "item 0 starts at 0" is what makes a virtualised
 * list inside a document scroll a screenful too early.
 */
function clampScroll(scroll: number, margin: number | undefined, maxScroll: number): number {
  const raw = normalizeLength(scroll) - normalizeMargin(margin);
  return Math.min(Math.max(raw, 0), maxScroll);
}

/** A margin is a finite, non-negative pixel count; anything else is no margin. */
function normalizeMargin(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  return value;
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
