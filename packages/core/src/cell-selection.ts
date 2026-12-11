// Logical cell selection for grid-like collections: active cell, range anchor
// and range end, with keyboard movement geometry shared with the grid focus
// engine. The optional DOM binding wires keyboard input, tab stops, selection
// attributes, focus tracking and virtual reveal retry; editing, clipboard and
// cell data remain host-owned.
//
// @experimental — may change in any minor release.

export { createCellSelection } from "./engines/cell-selection";
export { bindCellSelection } from "./bindings/cell-selection";
export type {
  CellSelection,
  CellSelectionKeyModifiers,
  CellSelectionOptions,
} from "./engines/cell-selection";
export type {
  CellSelectionBinding,
  CellSelectionBindingOptions,
  CellSelectionChange,
} from "./bindings/cell-selection";
