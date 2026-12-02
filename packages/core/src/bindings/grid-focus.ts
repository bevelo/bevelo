// The DOM binding for the grid-focus engine. The engine (engines/grid) is a
// pure state machine: it knows rows, columns and keys, nothing about elements.
// This binding owns the three things a grid keyboard needs in the document:
// exactly one tab stop among the cells, keydown wiring that prevents the
// browser's scroll on movement keys, and focus tracking so a pointer-pressed
// cell becomes the tab stop. The host owns the markup: cells can be divs in a
// flat container, buttons in a calendar, anything matching the selector in
// reading order.
//
// Internal module: not a public subpath.

import { createGridFocus } from "../engines/grid";
import type { GridCell, GridFocus } from "../engines/grid";

/** Options for {@link bindGridFocus}. */
export interface GridFocusBindingOptions {
  /** Selector matching one cell, in the grid's reading order. */
  readonly cellSelector: string;
  /**
   * How many columns the grid has right now. Read whenever the binding re-lays
   * out (refresh(), and on every mutation of the container's children), so a
   * responsive grid needs no new binding.
   */
  readonly columns: () => number;
  /** Whether an axis wraps at its ends instead of clamping. Defaults to false. */
  readonly wrap?: boolean;
  /** Cells the host blocks: movement never lands on one. Defaults to aria-disabled. */
  readonly isDisabled?: (element: HTMLElement) => boolean;
  /** How many rows PageUp/PageDown move. Defaults to 10. */
  readonly pageRows?: () => number;
  /** Called after the tab stop lands on a cell, by key or by press. */
  readonly onFocus?: (cell: GridCell, element: HTMLElement) => void;
}

/** The handle a grid-focus binding returns. */
export interface GridFocusBinding {
  /** The engine underneath, for hosts that need active() or a programmatic move. */
  readonly engine: GridFocus;
  /** Re-reads the cells after the host re-renders them. */
  refresh(): void;
  /** Tears every listener down. The host's markup is untouched. */
  dispose(): void;
}

function disabledDefault(element: HTMLElement): boolean {
  return element.getAttribute("aria-disabled") === "true";
}

function insideEditable(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") !== null
  );
}

/**
 * Binds 2D keyboard navigation to a container whose cells already exist.
 *
 * The binding derives a cell's row and column from its flat position in reading
 * order and the current column count, so the host never annotates positions.
 * Exactly one cell carries tabindex="0" at any time; the rest carry -1. RTL is
 * read from the container's direction on every key, because direction is a
 * document fact, not a creation-time option.
 */
export function bindGridFocus(container: HTMLElement, options: GridFocusBindingOptions): GridFocusBinding {
  const isDisabled = options.isDisabled ?? disabledDefault;
  let cells: HTMLElement[] = [];

  const rows = () => {
    const columns = Math.max(1, options.columns());
    return Math.ceil(cells.length / columns);
  };

  const engine = createGridFocus({
    columns: () => Math.max(1, options.columns()),
    rows,
    ...(options.wrap === undefined ? {} : { wrap: options.wrap }),
    isDisabled: (row, column) => {
      const columns = Math.max(1, options.columns());
      const element = cells[row * columns + column];
      return element === undefined || isDisabled(element);
    },
    ...(options.pageRows === undefined ? {} : { pageRows: options.pageRows }),
  });

  function writeTabStops(): void {
    const activeIndex = engine.index();
    for (const [index, cell] of cells.entries()) {
      cell.tabIndex = index === activeIndex ? 0 : -1;
    }
  }

  function refresh(): void {
    cells = [...container.querySelectorAll<HTMLElement>(options.cellSelector)];
    writeTabStops();
  }

  function moveFocus(cell: GridCell | undefined): void {
    writeTabStops();
    if (cell === undefined) return;
    const columns = Math.max(1, options.columns());
    const element = cells[cell.row * columns + cell.column];
    if (element === undefined) return;
    element.focus();
    options.onFocus?.(cell, element);
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || insideEditable(event.target)) return;
    const rtl = container.closest<HTMLElement>("[dir]")?.dir === "rtl";
    // key() commits the move itself: it exists to answer "should I preventDefault",
    // and a second move() here would jump two cells for one press.
    if (!engine.key(event.key, { ctrl: event.ctrlKey, meta: event.metaKey, rtl })) return;
    event.preventDefault();
    moveFocus(engine.active());
  };

  const onFocusIn = (event: FocusEvent): void => {
    const index = cells.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    engine.setActive(index);
    writeTabStops();
  };

  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("focusin", onFocusIn);
  refresh();

  return {
    engine,
    refresh,
    dispose() {
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("focusin", onFocusIn);
    },
  };
}
