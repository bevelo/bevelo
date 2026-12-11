// Fixed-pixel column resizing for tables and collection grids.
//
// The host owns column widths and layout. The session owns the resize gesture,
// separator range state, cancellation and the transient preview line, so a
// pointer move does not have to relayout the table on every frame.
//
// @stable

export { createColumnResize } from "./bindings/column-resize";
export type {
  ColumnResizeDetails,
  ColumnResizeEdge,
  ColumnResizeElements,
  ColumnResizeOptions,
  ColumnResizeReason,
  ColumnResizeSession,
  ColumnResizeState,
} from "./bindings/column-resize";
