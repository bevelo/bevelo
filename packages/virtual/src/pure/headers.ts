/**
 * @stable — follows semver.
 */
import { DEFAULT_OVERSCAN, computeRange } from "./range";
import type { RangeIndex } from "./range";
import { toRangeIndex } from "./measure";
import type { SizeIndex } from "./measure";
import { normalizeCount, normalizeLength, sanitizeSize } from "./sizes";

// Header geometry for a virtualised table or grid: the visible slice of a
// stacked header band, grouped header cells resolved to column spans, and the
// horizontal counterpart of the range maths. Everything here is pure — no DOM,
// no measurement — so the same numbers can be asserted directly in tests and
// handed to a renderer without a frame in between.

/** One header row inside the band, positioned in body coordinates. */
export interface HeaderRow {
  /** Row index in the stacked header, from the top. */
  readonly index: number;
  /** Body-coordinate top edge, i.e. the sum of the heights above this row. */
  readonly y: number;
  /** Row height in pixels; never negative and never NaN. */
  readonly height: number;
}

/** The slice of the header band that is visible at a given body scroll. */
export interface HeaderBand {
  /**
   * The visible rows, top to bottom. A row is reported whole even when the
   * scroll cuts through it: a pinned band pins whole rows, so the caller clips
   * at the band's edge rather than half-painting a row.
   */
  readonly rows: readonly HeaderRow[];
  /**
   * Body-coordinate offset of the first reported row — the translate that puts
   * the slice at the band's top. Equals the band's total height when no row is
   * visible.
   */
  readonly offset: number;
}

/** Everything {@link headerBand} needs. */
export interface HeaderBandOptions {
  /** Heights of the header rows, top to bottom. Invalid values count as zero. */
  readonly heights: readonly number[];
  /** How far the body has been scrolled, in pixels. */
  readonly scrollY: number;
  /** Visible height of the band area, in pixels. */
  readonly viewportHeight: number;
}

/**
 * Computes the header rows visible when the body has scrolled by `scrollY`.
 *
 * This is the vertical range maths applied to the header stack instead of the
 * body: prefix sums are built once and the two edges are found with binary
 * searches, so a deep grouped header costs O(n) to lay out and O(log n) per
 * scroll frame. The rows come back in body coordinates, so the renderer does
 * not have to keep its own running total in sync with the scroll position.
 *
 * Unlike {@link computeRange} the scroll is **not** clamped to
 * `total - viewportHeight`. A header band is not a scroller: when the body has
 * scrolled past the whole band there is nothing left to pin, and clamping would
 * pin the last viewport-height of headers forever. Reporting an empty slice is
 * what lets the caller unpin the band (or show a compact summary) at that
 * point. A caller that wants a permanently pinned band passes `scrollY: 0` and
 * lets the band's own clipping handle a header stack taller than the viewport.
 *
 * A row is visible when its half-open extent intersects
 * `[scrollY, scrollY + viewportHeight)`: a row ending exactly at the scroll
 * offset has scrolled past, and a row starting exactly at the bottom edge has
 * not started yet.
 */
export function headerBand({
  heights,
  scrollY,
  viewportHeight,
}: HeaderBandOptions): HeaderBand {
  const count = normalizeCount(heights.length);
  if (count === 0) return { rows: [], offset: 0 };

  // One pass for the prefix sums, exactly like the body range maths. Broken
  // heights (a row hidden with display:none reports NaN) degrade to zero so a
  // single bad measurement cannot poison every later lookup with NaN.
  const ends = new Float64Array(count + 1);
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    running += sanitizeSize(heights[index] ?? 0);
    ends[index + 1] = running;
  }

  const total = running;
  const viewport = normalizeLength(viewportHeight);
  const scroll = Math.min(normalizeLength(scrollY), total);

  // Scrolled past the end of the band: an empty slice anchored at the band's
  // bottom. Also covers an all-zero height list (`total === 0`).
  if (scroll >= total) return { rows: [], offset: total };

  const start = firstIndexEndingAfter(ends, count, scroll);
  if (viewport === 0) return { rows: [], offset: ends[start] ?? 0 };

  const end = firstIndexStartingAtOrAfter(ends, count, scroll + viewport);

  const rows: HeaderRow[] = [];
  for (let index = start; index < end; index += 1) {
    const y = ends[index] ?? 0;
    rows.push({ index, y, height: (ends[index + 1] ?? 0) - y });
  }
  return { rows, offset: ends[start] ?? 0 };
}

/** A group of consecutive columns in a grouped header, as authored. */
export interface HeaderGroup {
  /** Stable identity, used as the key by the renderer. */
  readonly id: string;
  /** Number of columns the group covers; a whole number >= 1. */
  readonly span: number;
  /** Optional label for the renderer; it is not part of the resolved output. */
  readonly label?: string;
}

/** A group resolved to the column grid: where it starts and how wide it is. */
export interface ResolvedHeaderGroup {
  readonly id: string;
  /** First column index covered by the group. */
  readonly start: number;
  /** Column count, unchanged from the input. */
  readonly span: number;
}

/**
 * Resolves grouped header rows to column start indices.
 *
 * Spans are validated instead of coerced: a span that is not a whole number
 * >= 1 is a structural bug in the column definition, not data, and silently
 * rounding it would leave the header cells misaligned with the body columns in
 * a way that only shows up as a visual shift. For the same reason passing
 * `columnCount` makes a span total that disagrees with the grid throw: the
 * renderer can then use `colSpan` and the group's `start` without a second
 * consistency check of its own.
 *
 * `columnCount` is optional so the function can also resolve a header band
 * before the grid reports its own count; the returned total span is the column
 * count in that case, which is exactly the value a caller checks against.
 */
export function groupedHeaders(
  groups: readonly HeaderGroup[],
  columnCount?: number,
): readonly ResolvedHeaderGroup[] {
  if (columnCount !== undefined) {
    if (!Number.isInteger(columnCount) || columnCount < 0) {
      throw new RangeError(
        `groupedHeaders columnCount must be a whole number >= 0, received ${String(columnCount)}`,
      );
    }
  }

  const resolved: ResolvedHeaderGroup[] = [];
  let start = 0;
  for (const group of groups) {
    if (!Number.isInteger(group.span) || group.span < 1) {
      throw new RangeError(
        `header group '${group.id}' needs a whole span >= 1, received ${String(group.span)}`,
      );
    }
    resolved.push({ id: group.id, start, span: group.span });
    start += group.span;
  }

  if (columnCount !== undefined && start !== columnCount) {
    throw new RangeError(
      `header groups span ${start} columns but the grid has ${columnCount}`,
    );
  }
  return resolved;
}

/** The horizontal render window, the mirror of the body `Range`. */
export interface ColumnWindow {
  /** First rendered column, inclusive. */
  readonly start: number;
  /** Last rendered column, exclusive. */
  readonly end: number;
  /**
   * Prefix-sum offset of `start`, i.e. the absolute pixel position of the first
   * rendered column. The consumer translates by this inside the scroller, so a
   * column cut by the viewport edge is positioned by the scroller's own scroll,
   * not by a per-column offset.
   */
  readonly offset: number;
  /** Pixel width of the whole column set. */
  readonly total: number;
}

/** Everything {@link columnWindow} needs. */
export interface ColumnWindowOptions {
  /** Column widths left to right. Invalid values count as zero. */
  readonly widths: readonly number[];
  /** Horizontal scroll offset of the scroller, in pixels. */
  readonly scrollX: number;
  /** Visible width of the viewport, in pixels. */
  readonly viewportWidth: number;
  /** Extra columns on each side; defaults to {@link DEFAULT_OVERSCAN}. */
  readonly overscan?: number;
}

/**
 * Windows a wide column set for horizontal scrolling.
 *
 * The same shape as {@link computeRange}, transposed: prefix sums are built
 * once from the widths and the two edges are found by binary search, never by
 * scanning columns. That matters for a grid with tens of thousands of columns:
 * a scan per scroll frame is O(n) while the prefix sums make it O(log n).
 *
 * The scroll offset is clamped to `total - viewportWidth`, because a real
 * scroller clamps `scrollLeft`; without the clamp a stale large offset would
 * render an empty window until the browser sent a corrected scroll event. A
 * viewport wider than the columns therefore always starts at column zero.
 */
export function columnWindow({
  widths,
  scrollX,
  viewportWidth,
  overscan,
}: ColumnWindowOptions): ColumnWindow {
  const count = normalizeCount(widths.length);
  if (count === 0) return { start: 0, end: 0, offset: 0, total: 0 };

  // The horizontal range *is* the body range with a different viewport and estimate. Sharing
  // it rather than keeping a second copy of the binary searches is what makes the two axes
  // one implementation: a fix to the window maths covers a grid's columns too, and a column
  // window cannot drift from a row window.
  const range = computeRange({
    count,
    scroll: scrollX,
    viewport: viewportWidth,
    estimate: (index) => sanitizeSize(widths[index] ?? 0),
    ...(overscan === undefined ? {} : { overscan }),
  });
  return { start: range.start, end: range.end, offset: range.offset, total: range.total };
}

/**
 * The window over a prefix-sum index, for a grid whose columns are lazily measured.
 *
 * The array-shaped {@link columnWindow} has to materialise every width before it can binary
 * search, which is the wrong cost for a sheet with 50,000 columns: the window is 20 of them.
 * This takes the index instead, so the frame costs O(log n) whether the grid has fifty
 * columns or fifty thousand.
 */
export function columnWindowFromIndex(
  index: RangeIndex | SizeIndex,
  options: { readonly scrollX: number; readonly viewportWidth: number; readonly overscan?: number },
): ColumnWindow {
  const rangeIndex = toRangeIndex(index);
  const range = computeRange({
    count: rangeIndex.count,
    scroll: options.scrollX,
    viewport: options.viewportWidth,
    estimate: () => 0,
    index: rangeIndex,
    ...(options.overscan === undefined ? {} : { overscan: options.overscan }),
  });
  return { start: range.start, end: range.end, offset: range.offset, total: range.total };
}

import type { SizeSource } from "./grid";

/** What column width sources sticky column helpers accept. */
export type StickyColumnWidths =
  | readonly number[]
  | (SizeSource & { readonly count: number });

function columnWidthCount(widths: StickyColumnWidths): number {
  return Array.isArray(widths)
    ? normalizeCount(widths.length)
    : normalizeCount((widths as SizeSource & { readonly count: number }).count);
}

function readColumnWidth(widths: StickyColumnWidths, index: number): number {
  return Array.isArray(widths)
    ? sanitizeSize(widths[index] ?? 0)
    : sanitizeSize((widths as SizeSource).sizeOf(index));
}

/** A frozen column: its index, its edge offset, and its width. */
export interface StickyColumnOffset {
  readonly index: number;
  /** Pixels from the grid's pinned edge (left for leading, right for trailing). */
  readonly offset: number;
  /** Sanitised column width. */
  readonly width: number;
}

/**
 * Left offsets for the frozen leading columns.
 *
 * Frozen columns are painted outside the horizontal window, at their natural
 * positions, so this is a straight prefix sum rather than range maths. Accepts
 * either a plain width array or a indexed SizeSource (so a 50k-column sheet can
 * read only the frozen prefix in O(frozenCount)). The frozen count is clamped to
 * the column count.
 */
export function stickyColumnOffsets(
  widths: StickyColumnWidths,
  frozenCount: number,
): readonly StickyColumnOffset[] {
  const count = columnWidthCount(widths);
  const frozen = clampFrozenCount(frozenCount, count);

  const offsets: StickyColumnOffset[] = [];
  let running = 0;
  for (let index = 0; index < frozen; index += 1) {
    const width = readColumnWidth(widths, index);
    offsets.push({ index, offset: running, width });
    running += width;
  }
  return offsets;
}

/**
 * Right offsets for frozen trailing columns, returned in ascending index order.
 *
 * Each entry's `offset` is its distance in pixels from the trailing edge of the
 * grid (0 for the last column, growing leftward).
 */
export function stickyTrailingColumnOffsets(
  widths: StickyColumnWidths,
  trailingCount: number,
): readonly StickyColumnOffset[] {
  const count = columnWidthCount(widths);
  const frozen = clampFrozenCount(trailingCount, count);
  if (frozen === 0) return [];

  const start = count - frozen;
  const offsets = new Array<StickyColumnOffset>(frozen);
  let running = 0;
  for (let index = count - 1; index >= start; index -= 1) {
    const width = readColumnWidth(widths, index);
    offsets[index - start] = { index, offset: running, width };
    running += width;
  }
  return offsets;
}

/** Freeze counts are whole and non-negative; Infinity means "every column". */
function clampFrozenCount(value: number, count: number): number {
  if (value === Infinity) return count;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.floor(value), count);
}

/** Smallest `index` in `[0, count]` whose end (prefix of index + 1) is past `offset`. */
function firstIndexEndingAfter(ends: Float64Array, count: number, offset: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((ends[middle + 1] ?? 0) <= offset) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Smallest `index` in `[0, count]` whose start (prefix of index) is at or past `offset`. */
function firstIndexStartingAtOrAfter(
  ends: Float64Array,
  count: number,
  offset: number,
): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((ends[middle] ?? 0) < offset) low = middle + 1;
    else high = middle;
  }
  return low;
}
