// Clipboard exchange for grid-like cell selections: exact internal matrix
// round trips, sanitized public TSV, range fill and clamped paste geometry.
// Cell data, coercion, commits and permissions remain host-owned.
//
// @experimental — may change in any minor release.

export { createCellClipboard, sanitizeCellClipboardText } from "./interactions/cell-clipboard";
export type {
  CellClipboard,
  CellClipboardData,
  CellClipboardEvent,
  CellClipboardOptions,
} from "./interactions/cell-clipboard";
