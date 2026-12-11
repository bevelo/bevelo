// Clipboard exchange for grid-like cell selections.
//
// The behavior owns the facts that must not diverge between collection
// implementations: which rectangle copy reads, row-major logical order over
// unmounted rows, exact internal matrix payloads, safe payload parsing,
// public TSV sanitization, single-value range fill, clamped paste geometry and
// post-paste selection. Cell meaning, display text, coercion, commits,
// persistence and permissions remain host-owned.
//
// Internal module: not a public subpath.

import { cellBounds, cellsToText, textToCells } from "../foundation/cells";
import type { CellAddress, CellBounds, CellRange } from "../foundation/cells";
import type { Cleanup } from "../signal";

const INTERNAL_MIME = "application/x-bevelo-cells";
const INTERNAL_VERSION = 1;
const TEXT_ENTRY_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

/** The clipboard surface the behavior uses. `DataTransfer` satisfies it. */
export interface CellClipboardData {
  setData(format: string, data: string): void;
  getData(format: string): string;
}

/** The clipboard event surface the behavior uses. `ClipboardEvent` satisfies it. */
export interface CellClipboardEvent {
  readonly target: EventTarget | null;
  readonly clipboardData: CellClipboardData | null;
  preventDefault(): void;
}

/** Options for {@link createCellClipboard}. */
export interface CellClipboardOptions {
  /** Logical row count, read per event so virtualization and mutations do not rebuild the behavior. */
  readonly rows: () => number;
  /** Logical column count, read per event. */
  readonly columns: () => number;
  /** The logical active cell, or undefined when the grid has none. */
  readonly active: () => CellAddress | undefined;
  /** The current logical selection rectangle, or undefined when only the active cell is selected. */
  readonly range: () => CellRange | undefined;
  /** Host display text for one logical cell. Must answer for unmounted rows too. */
  readonly read: (row: number, column: number) => string;
  /** Host write for one pasted logical cell, after its own coercion and validation. */
  readonly write?: (row: number, column: number, text: string) => void;
  /** Replaces the logical selection after a multi-cell paste. The anchor is the paste origin. */
  readonly select?: (range: CellRange) => void;
  /** Whether paste is refused right now, read per event. Copy remains enabled. */
  readonly readOnly?: () => boolean;
}

/** The behavior object {@link createCellClipboard} returns. */
export interface CellClipboard {
  /** Handles one copy event; returns whether the grid wrote clipboard data. */
  copyEvent(event: CellClipboardEvent): boolean;
  /** Handles one paste event; returns whether the grid consumed it. */
  pasteEvent(event: CellClipboardEvent): boolean;
  /** Wires scoped copy/paste listeners. A bound nested grid owns clipboard events inside it. */
  bind(scope: Element | Document): Cleanup;
  /** Removes every listener and refuses new input. Idempotent. */
  dispose(): void;
}

/**
 * Flattens a cell for public TSV and apostrophe-prefixes formula-like leading text.
 * The exact internal matrix payload is deliberately not sanitized.
 */
export function sanitizeCellClipboardText(text: string): string {
  const flattened = text.replace(/[\t\r\n]+/g, " ");
  return /^\s*[=+\-@]/.test(flattened) ? `'${flattened}` : flattened;
}

const countOf = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);

const clampBounds = (bounds: CellBounds, rows: number, columns: number): CellBounds | undefined => {
  if (rows <= 0 || columns <= 0) return undefined;
  const top = Math.max(0, bounds.top);
  const bottom = Math.min(rows - 1, bounds.bottom);
  const left = Math.max(0, bounds.left);
  const right = Math.min(columns - 1, bounds.right);
  if (bottom < top || right < left) return undefined;
  return { top, bottom, left, right };
};

const inGrid = (cell: CellAddress, rows: number, columns: number): boolean =>
  cell.row >= 0 && cell.row < rows && cell.column >= 0 && cell.column < columns;

const isTextEntry = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(TEXT_ENTRY_SELECTOR) !== null;

const isClipboardData = (value: unknown): value is CellClipboardData =>
  typeof value === "object" &&
  value !== null &&
  "setData" in value &&
  typeof value.setData === "function" &&
  "getData" in value &&
  typeof value.getData === "function";

const clipboardEventOf = (event: Event): CellClipboardEvent | undefined => {
  if (!("clipboardData" in event)) return undefined;
  const data = event.clipboardData;
  return {
    target: event.target,
    clipboardData: isClipboardData(data) ? data : null,
    preventDefault: () => event.preventDefault(),
  };
};

const isStringMatrix = (value: unknown): value is string[][] =>
  Array.isArray(value) &&
  value.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === "string"));

const parseInternalMatrix = (text: string): string[][] | undefined => {
  if (text === "") return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || !("version" in parsed) || !("cells" in parsed)) {
      return undefined;
    }
    return parsed.version === INTERNAL_VERSION && isStringMatrix(parsed.cells) ? parsed.cells : undefined;
  } catch {
    return undefined;
  }
};

/** Creates the clipboard behavior. DOM-free until `bind`. */
export function createCellClipboard(options: CellClipboardOptions): CellClipboard {
  const bound = new WeakSet<Element | Document>();
  const cleanups = new Set<Cleanup>();
  let disposed = false;

  const shape = (): { rows: number; columns: number } => ({
    rows: countOf(options.rows()),
    columns: countOf(options.columns()),
  });

  const copyBounds = (): CellBounds | undefined => {
    const { rows, columns } = shape();
    const range = options.range();
    if (range !== undefined) return clampBounds(cellBounds(range), rows, columns);
    const active = options.active();
    if (active === undefined || !inGrid(active, rows, columns)) return undefined;
    return { top: active.row, bottom: active.row, left: active.column, right: active.column };
  };

  const readMatrix = (bounds: CellBounds): string[][] => {
    const matrix: string[][] = [];
    for (let row = bounds.top; row <= bounds.bottom; row += 1) {
      const line: string[] = [];
      for (let column = bounds.left; column <= bounds.right; column += 1) {
        line.push(options.read(row, column));
      }
      matrix.push(line);
    }
    return matrix;
  };

  const copyEvent = (event: CellClipboardEvent): boolean => {
    if (disposed || isTextEntry(event.target) || event.clipboardData === null) return false;
    const bounds = copyBounds();
    if (bounds === undefined) return false;
    const matrix = readMatrix(bounds);
    if (matrix.length === 0) return false;
    event.preventDefault();
    event.clipboardData.setData("text/plain", cellsToText(matrix.map((row) => row.map(sanitizeCellClipboardText))));
    event.clipboardData.setData(INTERNAL_MIME, JSON.stringify({ version: INTERNAL_VERSION, cells: matrix }));
    return true;
  };

  const pasteMatrix = (data: CellClipboardData): string[][] => {
    const internal = parseInternalMatrix(data.getData(INTERNAL_MIME));
    if (internal !== undefined) return internal;
    return textToCells(data.getData("text/plain"));
  };

  const writeRectangle = (
    write: (row: number, column: number, text: string) => void,
    bounds: CellBounds,
    textAt: (row: number, column: number) => string,
  ): void => {
    for (let row = bounds.top; row <= bounds.bottom; row += 1) {
      for (let column = bounds.left; column <= bounds.right; column += 1) {
        write(row, column, textAt(row, column));
      }
    }
  };

  const pasteEvent = (event: CellClipboardEvent): boolean => {
    if (
      disposed ||
      options.write === undefined ||
      options.readOnly?.() === true ||
      isTextEntry(event.target) ||
      event.clipboardData === null
    ) {
      return false;
    }
    const write = options.write;
    const { rows, columns } = shape();
    const active = options.active();
    if (active === undefined || !inGrid(active, rows, columns)) return false;
    const matrix = pasteMatrix(event.clipboardData);
    if (matrix.length === 0) return false;

    const selection = options.range();
    if (matrix.length === 1 && matrix[0]?.length === 1 && selection !== undefined) {
      const bounds = clampBounds(cellBounds(selection), rows, columns);
      if (bounds === undefined) return false;
      const value = matrix[0][0] ?? "";
      event.preventDefault();
      writeRectangle(write, bounds, () => value);
      return true;
    }

    const width = matrix.reduce((widest, row) => Math.max(widest, row.length), 0);
    if (width === 0) return false;
    const bottom = Math.min(rows - 1, active.row + matrix.length - 1);
    const right = Math.min(columns - 1, active.column + width - 1);
    event.preventDefault();
    writeRectangle(write, { top: active.row, bottom, left: active.column, right }, (row, column) =>
      matrix[row - active.row]?.[column - active.column] ?? "",
    );
    options.select?.({
      anchor: { row: active.row, column: active.column },
      end: { row: bottom, column: right },
    });
    return true;
  };

  return {
    copyEvent,
    pasteEvent,
    bind(scope) {
      if (disposed || bound.has(scope)) return () => {};
      bound.add(scope);
      const onCopy = (event: Event): void => {
        event.stopPropagation();
        const clipboard = clipboardEventOf(event);
        if (clipboard !== undefined) copyEvent(clipboard);
      };
      const onPaste = (event: Event): void => {
        event.stopPropagation();
        const clipboard = clipboardEventOf(event);
        if (clipboard !== undefined) pasteEvent(clipboard);
      };
      scope.addEventListener("copy", onCopy);
      scope.addEventListener("paste", onPaste);
      let live = true;
      const cleanup = (): void => {
        if (!live) return;
        live = false;
        scope.removeEventListener("copy", onCopy);
        scope.removeEventListener("paste", onPaste);
        cleanups.delete(cleanup);
        bound.delete(scope);
      };
      cleanups.add(cleanup);
      return cleanup;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of [...cleanups]) cleanup();
    },
  };
}
