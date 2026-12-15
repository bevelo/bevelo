// Delete-key clearing for grid-like cell selections.
//
// The behavior owns the facts that must not diverge between collections:
// which keys count, text-entry refusal, active/range fallback, normalized
// row-major logical target geometry, clamping and nested-grid ownership. Cell
// eligibility, cleared-value representation, commits, persistence and undo
// grouping remain host-owned.
//
// Internal module: not a public subpath.

import { listen } from "@bevelo/runtime/events";
import { cellBounds } from "../foundation/cells";
import type { CellAddress, CellBounds, CellRange } from "../foundation/cells";
import type { Cleanup } from "../signal";
import { cellCount, cellInGrid, clampCellBounds, isTextEntryTarget } from "./shared";

/** The keyboard surface the behavior uses. `KeyboardEvent` satisfies it. */
export interface CellDeletionEvent {
  readonly target: EventTarget | null;
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
}

/** One batch of logical cells a Delete or Backspace gesture clears. */
export interface CellDeletionCommit {
  /** Normalized clamped rectangle the gesture read. */
  readonly bounds: CellBounds;
  /** Eligible target cells in row-major logical order. */
  readonly cells: readonly CellAddress[];
}

/** Options for {@link createCellDeletion}. */
export interface CellDeletionOptions {
  /** Logical row count, read per event so mutations do not rebuild the behavior. */
  readonly rows: () => number;
  /** Logical column count, read per event. */
  readonly columns: () => number;
  /** The logical active cell, or undefined when the grid has none. */
  readonly active: () => CellAddress | undefined;
  /** The current logical selection rectangle, or undefined when only the active cell is selected. */
  readonly range: () => CellRange | undefined;
  /** Whether one logical cell may be cleared, read per target cell. Defaults to true. */
  readonly eligible?: (row: number, column: number) => boolean;
  /** Whether deletion is refused right now, read per event. */
  readonly enabled?: () => boolean;
  /** Receives one batch after the gesture has been accepted. */
  readonly commit: (deletion: CellDeletionCommit) => void;
}

/** The behavior object {@link createCellDeletion} returns. */
export interface CellDeletion {
  /** Handles one keyboard event; returns whether the grid committed a deletion batch. */
  deleteEvent(event: CellDeletionEvent): boolean;
  /** Wires scoped Delete/Backspace listeners. A bound nested grid owns deletion keys inside it. */
  bind(scope: Element | Document): Cleanup;
  /** Removes every listener and refuses new input. Idempotent. */
  dispose(): void;
}

const deletionKey = (key: string): boolean => key === "Delete" || key === "Backspace";

const keyboardEventOf = (event: Event): CellDeletionEvent | undefined => {
  if (!("key" in event) || typeof event.key !== "string") return undefined;
  return {
    target: event.target,
    key: event.key,
    metaKey: "metaKey" in event && event.metaKey === true,
    ctrlKey: "ctrlKey" in event && event.ctrlKey === true,
    altKey: "altKey" in event && event.altKey === true,
    defaultPrevented: event.defaultPrevented,
    preventDefault: () => event.preventDefault(),
  };
};

/** Creates the cell-deletion behavior. DOM-free until `bind`. */
export function createCellDeletion(options: CellDeletionOptions): CellDeletion {
  const bound = new WeakSet<Element | Document>();
  const cleanups = new Set<Cleanup>();
  let disposed = false;

  const shape = (): { rows: number; columns: number } => ({
    rows: cellCount(options.rows()),
    columns: cellCount(options.columns()),
  });

  const targetBounds = (): CellBounds | undefined => {
    const { rows, columns } = shape();
    const range = options.range();
    if (range !== undefined) return clampCellBounds(cellBounds(range), rows, columns);
    const active = options.active();
    if (active === undefined || !cellInGrid(active, rows, columns)) return undefined;
    return { top: active.row, bottom: active.row, left: active.column, right: active.column };
  };

  const deleteEvent = (event: CellDeletionEvent): boolean => {
    if (
      disposed ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      !deletionKey(event.key) ||
      options.enabled?.() === false ||
      isTextEntryTarget(event.target)
    ) {
      return false;
    }
    const bounds = targetBounds();
    if (bounds === undefined) return false;
    const cells: CellAddress[] = [];
    for (let row = bounds.top; row <= bounds.bottom; row += 1) {
      for (let column = bounds.left; column <= bounds.right; column += 1) {
        if (options.eligible?.(row, column) !== false) cells.push({ row, column });
      }
    }
    if (cells.length === 0) return false;
    event.preventDefault();
    options.commit({ bounds, cells });
    return true;
  };

  return {
    deleteEvent,
    bind(scope) {
      if (disposed || bound.has(scope)) return () => {};
      bound.add(scope);
      const onKeyDown = (event: Event): void => {
        if (!("key" in event) || !deletionKey(String(event.key))) return;
        if (!isTextEntryTarget(event.target)) event.stopPropagation();
        const keyboard = keyboardEventOf(event);
        if (keyboard !== undefined) deleteEvent(keyboard);
      };
      const stopKeyDown = listen(scope, "keydown", onKeyDown);
      let live = true;
      const cleanup = (): void => {
        if (!live) return;
        live = false;
        stopKeyDown();
        cleanups.delete(cleanup);
        bound.delete(scope);
      };
      cleanups.add(cleanup);
      return cleanup;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of Array.from(cleanups)) cleanup();
    },
  };
}
