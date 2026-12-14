// A logical cell-selection engine: active cell, range anchor and range end.
//
// `createGridFocus` owns the movement geometry this engine reuses: arrows,
// Home/End, PageUp/PageDown, RTL and disabled-cell skipping. This engine owns
// the spreadsheet fact those movements change. A plain move collapses the
// rectangle to the landing cell; a Shift move moves the active edge while the
// anchor stays put. Tab is reading-order movement rather than range extension,
// and at the grid boundary it is left to the browser so focus can escape.
//
// The state is logical. Row and column identity, DOM focus, editing, clipboard
// and reveal belong to the host or its binding.
//
// Internal module: not a public subpath.

import type { CellAddress, CellRange } from "../foundation/cells";
import { createGridFocus } from "./grid";
import type { GridFocus, GridMoveOptions } from "./grid";

/** Options for {@link createCellSelection}. */
export interface CellSelectionOptions {
  /** How many rows the grid has right now. Read on every key. */
  readonly rows: () => number;
  /** How many columns the grid has right now. Read on every key. */
  readonly columns: () => number;
  /** Cells keyboard movement may not land on. */
  readonly isDisabled?: (row: number, column: number) => boolean;
  /** How many rows PageUp/PageDown move. Defaults to the grid engine's page. */
  readonly pageRows?: () => number;
  /** Whether the reading direction is right-to-left. Defaults to false. */
  readonly rtl?: boolean;
}

/** Modifiers one key carries. */
export interface CellSelectionKeyModifiers extends GridMoveOptions {
  readonly shift?: boolean;
  readonly alt?: boolean;
}

/** The logical cell-selection engine. */
export interface CellSelection {
  /** The keyboard interaction cell, or undefined before activation. */
  active(): CellAddress | undefined;
  /** The cell the current range is anchored on. */
  anchor(): CellAddress | undefined;
  /** The directional selection rectangle, collapsed to one cell when active. */
  range(): CellRange | undefined;
  /**
   * Activates one cell and collapses the range to it. Coordinates are clamped;
   * a disabled target resolves like the grid focus engine's programmatic focus.
   */
  activate(row: number, column: number): CellAddress | undefined;
  /**
   * Replaces the range, for a pointer gesture or host-owned selection restore.
   * `active` defaults to the anchor, matching a press-started rectangle.
   */
  select(range: CellRange, active?: CellAddress): void;
  /**
   * Handles one keyboard key. True means the key belongs to grid selection and
   * the caller should preventDefault. Tab at a boundary returns false so the
   * browser can move focus out of the grid.
   */
  key(key: string, modifiers?: CellSelectionKeyModifiers): boolean;
  /** Clears the active cell and range. */
  clear(): void;
}

function count(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function clamp(value: number, max: number): number {
  return Math.min(Math.max(0, value), max);
}

function same(a: CellAddress | undefined, b: CellAddress | undefined): boolean {
  return a?.row === b?.row && a?.column === b?.column;
}

function copy(cell: CellAddress): CellAddress {
  return { row: cell.row, column: cell.column };
}

const GRID_MOVEMENT_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** Creates one logical cell-selection engine. */
export function createCellSelection(options: CellSelectionOptions): CellSelection {
  const movement: GridFocus = createGridFocus({
    rows: options.rows,
    columns: options.columns,
    ...(options.isDisabled === undefined ? {} : { isDisabled: options.isDisabled }),
    ...(options.pageRows === undefined ? {} : { pageRows: options.pageRows }),
    ...(options.rtl === undefined ? {} : { rtl: options.rtl }),
  });

  let activeCell: CellAddress | undefined;
  let anchorCell: CellAddress | undefined;
  let endCell: CellAddress | undefined;

  const shape = (): { rows: number; columns: number } => ({
    rows: count(options.rows()),
    columns: count(options.columns()),
  });

  const inside = (cell: CellAddress): CellAddress | undefined => {
    const grid = shape();
    if (grid.rows === 0 || grid.columns === 0 || !Number.isFinite(cell.row) || !Number.isFinite(cell.column)) {
      return undefined;
    }
    return {
      row: clamp(Math.floor(cell.row), grid.rows - 1),
      column: clamp(Math.floor(cell.column), grid.columns - 1),
    };
  };

  /** Resolves a keyboard-focusable position through the shared grid geometry. */
  const place = (cell: CellAddress): CellAddress | undefined => {
    const clamped = inside(cell);
    if (clamped === undefined) {
      return undefined;
    }
    const landed = movement.focus(clamped.row, clamped.column);
    return landed === undefined ? undefined : { row: landed.row, column: landed.column };
  };

  const publishCollapsed = (cell: CellAddress): void => {
    activeCell = copy(cell);
    anchorCell = copy(cell);
    endCell = copy(cell);
  };

  const publishMove = (cell: CellAddress, shift: boolean): void => {
    if (shift) {
      const anchor = anchorCell ?? activeCell ?? cell;
      activeCell = copy(cell);
      anchorCell = copy(anchor);
      endCell = copy(cell);
      return;
    }
    publishCollapsed(cell);
  };

  const syncMovement = (): CellAddress | undefined => {
    if (activeCell === undefined) {
      return undefined;
    }
    const landed = place(activeCell);
    if (landed === undefined) {
      activeCell = undefined;
      anchorCell = undefined;
      endCell = undefined;
      return undefined;
    }
    if (!same(landed, activeCell)) {
      publishCollapsed(landed);
    }
    return landed;
  };

  const scanTab = (start: CellAddress, step: 1 | -1): CellAddress | undefined => {
    const grid = shape();
    const total = grid.rows * grid.columns;
    if (total === 0) {
      return undefined;
    }
    let flat = start.row * grid.columns + start.column + step;
    while (flat >= 0 && flat < total) {
      const cell = {
        row: Math.floor(flat / grid.columns),
        column: flat % grid.columns,
      };
      if (options.isDisabled?.(cell.row, cell.column) !== true) {
        return cell;
      }
      flat += step;
    }
    return undefined;
  };

  const moveWithGridKey = (key: string, modifiers: CellSelectionKeyModifiers): boolean => {
    const before = syncMovement();
    if (before === undefined) {
      return false;
    }
    if (!movement.key(key, modifiers)) {
      return false;
    }
    const next = movement.active();
    if (next !== undefined && !same(next, before)) {
      publishMove(next, modifiers.shift === true);
    }
    return true;
  };

  return {
    active() {
      return activeCell === undefined ? undefined : copy(activeCell);
    },
    anchor() {
      return anchorCell === undefined ? undefined : copy(anchorCell);
    },
    range() {
      if (anchorCell === undefined || endCell === undefined) {
        return undefined;
      }
      return { anchor: copy(anchorCell), end: copy(endCell) };
    },
    activate(row, column) {
      const landed = place({ row, column });
      if (landed === undefined) {
        return undefined;
      }
      publishCollapsed(landed);
      return copy(landed);
    },
    select(range, active = range.anchor) {
      const anchor = inside(range.anchor);
      const end = inside(range.end);
      const nextActive = place(active);
      if (anchor === undefined || end === undefined || nextActive === undefined) {
        activeCell = undefined;
        anchorCell = undefined;
        endCell = undefined;
        return;
      }
      activeCell = copy(nextActive);
      anchorCell = anchor;
      endCell = end;
    },
    key(key, modifiers = {}) {
      if (modifiers.alt === true) {
        return false;
      }
      if ((modifiers.ctrl === true || modifiers.meta === true) && key !== "Home" && key !== "End") {
        return false;
      }
      if (GRID_MOVEMENT_KEYS.has(key)) {
        return moveWithGridKey(key, modifiers);
      }
      if (key === "Enter") {
        return moveWithGridKey(modifiers.shift === true ? "ArrowUp" : "ArrowDown", { ...modifiers, shift: false });
      }
      if (key === "Tab") {
        const before = syncMovement();
        if (before === undefined) {
          return false;
        }
        const next = scanTab(before, modifiers.shift === true ? -1 : 1);
        if (next === undefined) {
          return false;
        }
        publishCollapsed(next);
        movement.focus(next.row, next.column);
        return true;
      }
      if (key === "Escape") {
        if (activeCell === undefined || same(anchorCell, endCell)) {
          return false;
        }
        publishCollapsed(activeCell);
        return true;
      }
      return false;
    },
    clear() {
      activeCell = undefined;
      anchorCell = undefined;
      endCell = undefined;
    },
  };
}
