// Shared operation composition for grid-like cell selections: clipboard,
// deletion, fill and gesture-driven autoscroll around one selection owner.
// Cell data, property types, editors, validation, persistence and undo remain
// host-owned.
//
// @stable

export { bindCellOperations } from "./bindings/cell-operations";
export type {
  CellClipboardOperationOptions,
  CellDeletionOperationOptions,
  CellFillAreaOperationOptions,
  CellFillOperationOptions,
  CellOperationsAutoscrollOptions,
  CellOperationsBinding,
  CellOperationsOptions,
  CellOperationsSelection,
} from "./bindings/cell-operations";
