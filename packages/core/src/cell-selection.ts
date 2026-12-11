// Logical cell selection for grid-like collections: active cell, range anchor
// and range end, with keyboard movement geometry shared with the grid focus
// engine. DOM focus, reveal, editing, clipboard and cell data remain host-owned.
//
// @experimental — may change in any minor release.

export { createCellSelection } from "./engines/cell-selection";
export type {
  CellSelection,
  CellSelectionKeyModifiers,
  CellSelectionOptions,
} from "./engines/cell-selection";
