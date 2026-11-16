// A grid focus engine: two axes, one tab stop, no DOM.
//
// The roving engine (./roving) models one axis and owns the DOM it walks. A grid
// adds a second axis, and the two jobs a grid's keyboard needs are different: the
// host already knows the shape (a column count, a row count, which cells are
// disabled), so the engine can be pure geometry. It answers "where does this key
// go", and the host maps that answer onto an element. Nothing here reads the
// document, which is why the whole keyboard contract is testable without a
// component, a container or a mount.
//
// The tab stop is one cell, reported as a flat index (row * columns + column) —
// the number DOM order gives the same cell — so a component never has to hold a
// second copy of "which cell is the stop". It reads index() after a key and
// writes the tab stop, or renders tabindex from that number.
//
// Movement policy is the APG grid's, pinned here rather than in each caller:
//
//   - Left/Right stay in the row; without wrap they clamp at the row's ends.
//   - Up/Down stay in the column; without wrap they clamp at the column's ends.
//   - Home/End go to the row's ends; with Ctrl/Cmd they go to the grid's ends.
//     A one-column grid has no row interior, so there Home/End already are the
//     grid's ends: the difference a second column would make does not exist.
//   - PageUp/PageDown move by a page of rows, ten by default — the same page
//     step the table component uses, because a "page" the kit cannot see must at
//     least be the same guess everywhere.
//   - RTL swaps Left/Right: the arrows follow the reading direction, not the
//     geometry.
//   - A disabled cell is passed over in the direction of travel. A movement that
//     runs out of enabled cells is not a movement: the key is still reported as
//     handled (so the caller can preventDefault instead of scrolling the page),
//     but index() does not change. Wrapping is the only thing that turns an end
//     back into a beginning, and it wraps within the axis — a row for Left/Right,
//     a column for Up/Down — so "stay in the row" and "stay in the column" remain
//     true with wrap on.
//   - An empty grid has no tab stop: index() is -1. A grid whose every cell is
//     disabled answers the same way, because a tab stop that goes nowhere is a
//     lie a screen reader repeats.
//
// The shape is read through functions rather than values because a grid is
// resized by the host: a virtualised table gets more rows, a calendar changes
// month, a seat map is filtered. Every read re-validates the active cell against
// the current shape, so the tab stop can never point at a cell that no longer
// exists or has since been disabled.
//
// @stable — follows semver.

/** A cell's position in the grid: zero-based row and column. */
export interface GridCell {
  readonly row: number;
  readonly column: number;
}

/** Options for {@link createGridFocus}. */
export interface GridFocusOptions {
  /**
   * How many columns the grid has right now. Read on every call, so a grid that
   * reflows (one column on a phone, six on a desktop) needs no new engine.
   */
  readonly columns: () => number;
  /** How many rows the grid has right now. */
  readonly rows: () => number;
  /** Whether an axis wraps at its ends instead of clamping. Defaults to false. */
  readonly wrap?: boolean;
  /**
   * Whether the reading direction is right-to-left. Defaults to false. It can be
   * overridden per call, because a grid can sit in a subtree whose direction
   * differs from the one the engine was created in.
   */
  readonly rtl?: boolean;
  /** Cells the host blocks: movement never lands on one, and the tab stop skips it. */
  readonly isDisabled?: (row: number, column: number) => boolean;
  /** How many rows PageUp/PageDown move. Defaults to 10. */
  readonly pageRows?: () => number;
}

/** Ctrl/Cmd, as the engine sees them: only Home and End read them. */
export interface GridKeyModifiers {
  readonly ctrl?: boolean;
  readonly meta?: boolean;
}

/** Per-call overrides for {@link GridFocus.move}. */
export interface GridMoveOptions extends GridKeyModifiers {
  /** Overrides the engine's rtl for this one move. */
  readonly rtl?: boolean;
}

interface GridSize {
  readonly rows: number;
  readonly columns: number;
}

type Axis = "column" | "row";

/** The engine a grid's keyboard runs on. */
export interface GridFocus {
  /**
   * Moves the tab stop to a cell, programmatically.
   *
   * Coordinates are clamped into the grid, and a disabled target is passed over
   * in reading order (wrapping once), because the document cannot focus a
   * disabled control: landing on one would produce a tab stop that goes nowhere.
   * Returns the cell the stop actually landed on, or undefined when the grid has
   * no enabled cell at all.
   */
  focus(row: number, column: number): GridCell | undefined;
  /**
   * Moves the tab stop with one key and reports where it landed.
   *
   * Commits the move (index() follows) and returns undefined when the key is not
   * a movement key, when the grid is empty, when there is no enabled cell to
   * stand on, or when the move is blocked (an end without wrap, or a direction
   * with only disabled cells in it). A press at the end of a row therefore
   * reports undefined while still being a key the engine handles; use key() for
   * the "should I preventDefault" question.
   */
  move(key: string, options?: GridMoveOptions): GridCell | undefined;
  /** The flat index of the tab stop: row * columns + column, or -1 for no stop. */
  index(): number;
  /**
   * Moves the tab stop to a flat index, programmatically. An index past the end is
   * clamped; a negative or non-finite one changes nothing, because a grid with a
   * free cell always has a stop — a host that wants none renders no cells.
   */
  setActive(index: number): void;
  /**
   * Handles a keydown's key, and answers the caller's only other question: was it
   * handled?
   *
   * True means the key belongs to the engine and the caller should preventDefault
   * and then read index(); including when the move was blocked at an end, since
   * an arrow at the last row must not scroll the page. False means the key is not
   * a movement key, or the grid is empty (nothing to handle, so the browser's
   * default is the honest result).
   */
  key(key: string, modifiers?: GridKeyModifiers): boolean;
  /** A copy of the active cell, or undefined when there is no tab stop. */
  active(): GridCell | undefined;
}

/** The keys the engine owns. Anything else is the host's. */
const MOVEMENT_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** How many rows a page is when the host does not say. Matches the table's PAGE_STEP. */
const DEFAULT_PAGE_ROWS = 10;

function count(value: number): number {
  // A host computing a count from a measurement can produce NaN or a fraction;
  // a grid of 2.7 columns is not a grid, and NaN must not become a loop bound.
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Creates the focus engine for one grid.
 *
 * The engine starts with no active cell and resolves one on first use: the first
 * enabled cell in reading order. A host that wants the tab stop on a chosen cell
 * calls focus() (or setActive()) once, at mount.
 */
export function createGridFocus(options: GridFocusOptions): GridFocus {
  const wrap = options.wrap === true;
  const rtl = options.rtl === true;
  let current: GridCell | undefined;

  const size = (): GridSize => ({
    rows: count(options.rows()),
    columns: count(options.columns()),
  });

  const enabled = (cell: GridCell, grid: GridSize): boolean =>
    cell.row >= 0 &&
    cell.row < grid.rows &&
    cell.column >= 0 &&
    cell.column < grid.columns &&
    options.isDisabled?.(cell.row, cell.column) !== true;

  /**
   * Walks the flat grid in reading order from a flat index, wrapping once.
   *
   * Used for the grid's start and for re-resolving the tab stop, the questions
   * that are not about a single axis. The bound is one lap, so a grid with no
   * enabled cell stops when it comes back to where it started instead of looping.
   */
  const scanForward = (start: number, grid: GridSize): GridCell | undefined => {
    const total = grid.rows * grid.columns;
    let cursor = start;
    for (let visited = 0; visited < total; visited += 1) {
      if (cursor >= total) {
        cursor = 0;
      }
      const cell: GridCell = {
        row: Math.floor(cursor / grid.columns),
        column: cursor % grid.columns,
      };
      if (enabled(cell, grid)) {
        return cell;
      }
      cursor += 1;
    }
    // One lap with no enabled cell: the grid has nowhere to stand.
  };

  /**
   * The last enabled cell from a flat index backward.
   *
   * No wrap is needed in this direction: the caller starts at the last cell, and
   * the loop bound is exactly the distance to the first one.
   */
  const scanBackward = (start: number, grid: GridSize): GridCell | undefined => {
    const total = grid.rows * grid.columns;
    let cursor = start;
    for (let visited = 0; visited < total; visited += 1) {
      const cell: GridCell = {
        row: Math.floor(cursor / grid.columns),
        column: cursor % grid.columns,
      };
      if (enabled(cell, grid)) {
        return cell;
      }
      cursor -= 1;
    }
  };

  /**
   * Walks one axis from a cell, skipping disabled cells, without leaving the
   * axis: a column scan changes the column and keeps the row, a row scan changes
   * the row and keeps the column. This is what makes "stay in the row" true.
   */
  const scanAxis = (
    start: GridCell,
    axis: Axis,
    step: 1 | -1,
    grid: GridSize,
  ): GridCell | undefined => {
    const span = axis === "column" ? grid.columns : grid.rows;
    let row = start.row;
    let column = start.column;
    for (let visited = 0; visited < span; visited += 1) {
      if (axis === "column") {
        column += step;
        if (column < 0 || column >= grid.columns) {
          if (!wrap) {
            return undefined;
          }
          column = step > 0 ? 0 : grid.columns - 1;
        }
      } else {
        row += step;
        if (row < 0 || row >= grid.rows) {
          if (!wrap) {
            return undefined;
          }
          row = step > 0 ? 0 : grid.rows - 1;
        }
      }
      const cell: GridCell = { row, column };
      if (enabled(cell, grid)) {
        return cell;
      }
    }
    // The bound is the axis length, so a wrapped scan always comes back to the
    // cell it started on; without wrap the boundary returned above. There is
    // nothing left for this path to say.
  };

  const firstEnabled = (grid: GridSize): GridCell | undefined => scanForward(0, grid);

  /**
   * Reconciles the active cell with the grid as it is now.
   *
   * A grid is resized and re-filtered by its host: rows appear, a cell becomes
   * disabled, a column count drops. Re-validating on every read is what keeps
   * index() honest; it never names a cell that is out of bounds or blocked, so a
   * component's tab stop can never point somewhere focus cannot go.
   */
  const settle = (): GridSize => {
    const grid = size();
    const total = grid.rows * grid.columns;
    if (total === 0) {
      current = undefined;
      return grid;
    }
    if (current === undefined) {
      current = firstEnabled(grid);
      return grid;
    }
    current = {
      row: clamp(current.row, 0, grid.rows - 1),
      column: clamp(current.column, 0, grid.columns - 1),
    };
    if (!enabled(current, grid)) {
      current = scanForward(current.row * grid.columns + current.column, grid);
    }
    return grid;
  };

  /** The page height a PageUp/PageDown uses, sanitised: the option, or ten rows. */
  const pageRows = (): number => {
    const declared = options.pageRows?.();
    return declared !== undefined && Number.isFinite(declared) && declared >= 1
      ? Math.floor(declared)
      : DEFAULT_PAGE_ROWS;
  };

  /** The cell an arrow points at, in reading direction rather than geometry. */
  const arrowTarget = (
    key: string,
    grid: GridSize,
    readingRtl: boolean,
  ): GridCell | undefined => {
    if (current === undefined) {
      return undefined;
    }
    if (key === "ArrowLeft" || key === "ArrowRight") {
      // In RTL the visual left is the next cell, so the pair swaps rather than
      // the layout: the arrows follow the text direction the user reads.
      const forward = key === "ArrowRight";
      const step: 1 | -1 = forward !== readingRtl ? 1 : -1;
      return scanAxis(current, "column", step, grid);
    }
    return scanAxis(current, "row", key === "ArrowDown" ? 1 : -1, grid);
  };

  /** Where Home/End land: the grid's ends with Ctrl/Cmd, the row's ends without. */
  const edgeTarget = (
    key: string,
    grid: GridSize,
    modifiers: GridKeyModifiers,
  ): GridCell | undefined => {
    if (current === undefined) {
      return undefined;
    }
    // A one-column grid has no row interior: its row's ends are the grid's
    // ends, so Home/End answer the grid question whether or not Ctrl/Cmd came
    // along. Without this a one-column grid (the table, the tree-grid) would
    // have two keys that can never move the stop.
    const wholeGrid =
      modifiers.ctrl === true || modifiers.meta === true || grid.columns === 1;
    if (wholeGrid) {
      const total = grid.rows * grid.columns;
      return key === "Home" ? scanForward(0, grid) : scanBackward(total - 1, grid);
    }
    // Start one cell outside the row so the row's first/last cell is the first
    // candidate, and let the scan stop at the row's ends rather than wrapping.
    const start: GridCell = {
      row: current.row,
      column: key === "Home" ? -1 : grid.columns,
    };
    return scanAxis(start, "column", key === "Home" ? 1 : -1, grid);
  };

  /** Where PageUp/PageDown land: a page of rows away, in the same column. */
  const pageTarget = (key: string, grid: GridSize): GridCell | undefined => {
    if (current === undefined) {
      return undefined;
    }
    const step: 1 | -1 = key === "PageDown" ? 1 : -1;
    const row = clamp(current.row + step * pageRows(), 0, grid.rows - 1);
    if (row === current.row) {
      // A page taller than the grid at the edge is not a move; reported as
      // unhandled-by-movement so index() stays put.
      return undefined;
    }
    // One row before the landing (in the direction of travel) so the landing row
    // is the first candidate and a disabled cell there is skipped onward.
    return scanAxis({ row: row - step, column: current.column }, "row", step, grid);
  };

  /** Where a key points, or undefined when the key is not one of the engine's. */
  const targetFor = (
    key: string,
    grid: GridSize,
    moveOptions: GridMoveOptions,
  ): GridCell | undefined => {
    switch (key) {
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown":
        return arrowTarget(key, grid, moveOptions.rtl ?? rtl);
      case "Home":
      case "End":
        return edgeTarget(key, grid, moveOptions);
      case "PageUp":
      case "PageDown":
        return pageTarget(key, grid);
      default:
        return undefined;
    }
  };

  const move = (key: string, moveOptions: GridMoveOptions = {}): GridCell | undefined => {
    const grid = settle();
    if (grid.rows * grid.columns === 0) {
      return undefined;
    }
    const target = targetFor(key, grid, moveOptions);
    if (target === undefined || current === undefined) {
      return undefined;
    }
    if (target.row === current.row && target.column === current.column) {
      return undefined;
    }
    current = target;
    return { row: current.row, column: current.column };
  };

  /** Resolves a programmatic position, skipping a disabled target in reading order. */
  const place = (row: number, column: number): GridCell | undefined => {
    const grid = settle();
    const total = grid.rows * grid.columns;
    if (total === 0 || !Number.isFinite(row) || !Number.isFinite(column)) {
      return undefined;
    }
    const target: GridCell = {
      row: clamp(Math.floor(row), 0, grid.rows - 1),
      column: clamp(Math.floor(column), 0, grid.columns - 1),
    };
    const landed = enabled(target, grid)
      ? target
      : scanForward(target.row * grid.columns + target.column, grid);
    if (landed === undefined) {
      return undefined;
    }
    current = landed;
    return { row: landed.row, column: landed.column };
  };

  return {
    focus(row, column) {
      return place(row, column);
    },
    move,
    index() {
      const grid = settle();
      if (current === undefined) {
        return -1;
      }
      return current.row * grid.columns + current.column;
    },
    setActive(index) {
      const grid = settle();
      const total = grid.rows * grid.columns;
      if (total === 0 || !Number.isFinite(index) || index < 0) {
        return;
      }
      const flat = Math.min(Math.floor(index), total - 1);
      place(Math.floor(flat / grid.columns), flat % grid.columns);
    },
    key(key, modifiers = {}) {
      const grid = settle();
      if (grid.rows * grid.columns === 0 || !MOVEMENT_KEYS.has(key)) {
        return false;
      }
      // The movement is attempted for its effect on the tab stop. Whether it
      // moved is not what "handled" means: an arrow at the last row is ours, and
      // the browser must not scroll the page behind it.
      move(key, modifiers);
      return true;
    },
    active() {
      settle();
      return current === undefined ? undefined : { row: current.row, column: current.column };
    },
  };
}