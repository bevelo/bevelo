/**
 * Two-dimensional windowing: a grid that scrolls both ways.
 *
 * tanstack/virtual windows one axis and leaves the other to the host, so a spreadsheet with
 * 50,000 columns and 50,000 rows gets a row window and a 50,000-cell row. This module
 * windows both, from the same range maths as `computeRange`, and it accepts the same
 * prefix-sum index — so a scroll frame on a 50,000 × 50,000 grid costs O(log n) per axis,
 * exactly what one list costs, not the product.
 *
 * It composes rather than reimplements: both bands are `computeRange` with a swapped
 * estimate, so a fix to the range maths reaches the grid, and a grid satisfies the same
 * conformance rules as a list.
 *
 * @stable — follows semver.
 */
import { computeRange } from "./range";
import type { Range, RangeIndex } from "./range";
import { toRangeIndex } from "./measure";
import type { SizeIndex } from "./measure";
import { normalizeCount } from "./sizes";

/**
 * A frozen edge: a number of leading rows or columns that stay painted while the rest
 * scrolls. Distinct from a window's overscan, which only widens what is rendered.
 */
export interface FrozenEdges {
  /** Leading rows painted outside the vertical window. */
  readonly rows?: number;
  /** Leading columns painted outside the horizontal window. */
  readonly columns?: number;
}

/** The area a grid should render. */
export interface GridWindow {
  /** The rows to render. `rows.offset` is the y translate for the first rendered row. */
  readonly rows: Range;
  /** The columns to render. `columns.offset` is the x translate for the first one. */
  readonly columns: Range;
  /**
   * Leading rows that must stay painted *outside* the vertical window, ascending.
   *
   * These are not translated by `rows.offset`: a renderer that folded them into the window
   * would move them with the scroll, which is the definition of not being frozen.
   */
  readonly frozenRows: readonly number[];
  /** The same for columns. */
  readonly frozenColumns: readonly number[];
}

/** Everything {@link gridWindow} needs. */
export interface GridWindowOptions {
  readonly rowCount: number;
  readonly columnCount: number;
  /** Height of a row, or a per-row estimate. */
  readonly rowSize: number | ((row: number) => number);
  /** Width of a column, or a per-column estimate. */
  readonly columnSize: number | ((column: number) => number);
  /** Measured row height, when the host keeps one outside an index. */
  readonly measuredRow?: (row: number) => number | undefined;
  /** Measured column width, when the host keeps one outside an index. */
  readonly measuredColumn?: (column: number) => number | undefined;
  /**
   * A live prefix-sum index over the rows, or the columns.
   *
   * Without these both axes scan, which is O(rows + columns) per frame — fine for the first
   * paint and for a thousand rows, and not fine for a 50,000-column sheet. With them each
   * axis is two binary searches. A `SizeIndex` is accepted directly and adapted here, so a
   * host that already measures rows does not have to know about the range layer's shape.
   */
  readonly rowIndex?: RangeIndex | SizeIndex;
  readonly columnIndex?: RangeIndex | SizeIndex;
  readonly scrollTop: number;
  readonly scrollLeft: number;
  readonly viewportHeight: number;
  readonly viewportWidth: number;
  readonly overscan?: number;
  readonly scrollMargin?: number;
  readonly frozen?: FrozenEdges;
}

/**
 * Computes the band of a grid to render.
 *
 * The two axes are independent — a row's height does not depend on which columns are
 * visible — so each runs its own window and the cost is the sum of the two, never the
 * product. Frozen rows and columns are reported separately because they are painted at
 * their natural offsets rather than at the window's: that is what "frozen" means, and it is
 * why a renderer cannot simply union them into the window.
 */
export function gridWindow(options: GridWindowOptions): GridWindow {
  const rowCount = normalizeCount(options.rowCount);
  const columnCount = normalizeCount(options.columnCount);
  const frozenRowCount = clampFrozen(options.frozen?.rows, rowCount);
  const frozenColumnCount = clampFrozen(options.frozen?.columns, columnCount);
  const rowEstimate = sizeReader(options.rowSize);
  const columnEstimate = sizeReader(options.columnSize);

  const shared = {
    ...(options.overscan === undefined ? {} : { overscan: options.overscan }),
    ...(options.scrollMargin === undefined ? {} : { scrollMargin: options.scrollMargin }),
  };

  const rows = computeRange({
    count: rowCount,
    scroll: options.scrollTop,
    viewport: options.viewportHeight,
    estimate: rowEstimate,
    ...shared,
    ...(options.measuredRow === undefined ? {} : { measured: options.measuredRow }),
    ...(options.rowIndex === undefined ? {} : { index: asRangeIndex(options.rowIndex) }),
  });

  const columns = computeRange({
    count: columnCount,
    // The horizontal axis shares every rule with the vertical one, including the margin
    // clamp — a grid whose rows sit under a toolbar has no horizontal margin, and passing
    // the same one would offset the columns by it. So the margin is deliberately not shared.
    scroll: options.scrollLeft,
    viewport: options.viewportWidth,
    estimate: columnEstimate,
    ...(options.overscan === undefined ? {} : { overscan: options.overscan }),
    ...(options.measuredColumn === undefined ? {} : { measured: options.measuredColumn }),
    ...(options.columnIndex === undefined ? {} : { index: asRangeIndex(options.columnIndex) }),
  });

  return {
    rows,
    columns,
    frozenRows: indicesBelow(frozenRowCount, rows.start),
    frozenColumns: indicesBelow(frozenColumnCount, columns.start),
  };
}

/**
 * The cells of a window, row-major, with their offsets.
 *
 * A generator: a host that draws only what its own clipping lets through stops early and
 * never pays for the rest. The offsets come from the caller's size source rather than from
 * the window, because a window reports the band's edges and not every cell's position.
 */
export function* gridCells(window: GridWindow, rows: SizeSource, columns: SizeSource): Generator<GridCell> {
  for (let row = window.rows.start; row < window.rows.end; row += 1) {
    const y = rows.offsetOf(row);
    const height = rows.sizeOf(row);
    for (let column = window.columns.start; column < window.columns.end; column += 1) {
      yield { row, column, y, x: columns.offsetOf(column), height, width: columns.sizeOf(column) };
    }
  }
}

/** One cell in the visible band. */
export interface GridCell {
  readonly row: number;
  readonly column: number;
  /** Pixel offset of the row from the grid's top. */
  readonly y: number;
  /** Pixel offset of the column from the grid's left. */
  readonly x: number;
  readonly height: number;
  readonly width: number;
}

/** What {@link gridCells} needs from a size source. A `SizeIndex` satisfies it. */
export interface SizeSource {
  /** Pixel size of one index. */
  sizeOf(index: number): number;
  /** Pixel offset of one index from the start. */
  offsetOf(index: number): number;
}

/** A size is a number or a per-index reader; normalised to a reader. */
function sizeReader(size: number | ((index: number) => number)): (index: number) => number {
  return typeof size === "function" ? size : () => size;
}

/** Either index shape, as the range layer's. Detected by `total`, the one member they differ on. */
function asRangeIndex(index: RangeIndex | SizeIndex): RangeIndex {
  return typeof (index as { total?: unknown }).total === "function" ? toRangeIndex(index as SizeIndex) : (index as RangeIndex);
}

/** Freeze counts are whole and non-negative; Infinity means "every row or column". */
function clampFrozen(value: number | undefined, count: number): number {
  if (value === undefined) return 0;
  if (value === Infinity) return count;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.floor(value), count);
}

/**
 * The frozen indices that are still above/left of the window.
 *
 * Once the window has scrolled to include a frozen row, painting it twice is the bug this
 * filter prevents: the window owns it, and the window's own translate places it correctly.
 */
function indicesBelow(limit: number, windowStart: number): readonly number[] {
  const top = Math.min(limit, Math.max(0, windowStart));
  const out: number[] = [];
  for (let index = 0; index < top; index += 1) out.push(index);
  return out;
}
