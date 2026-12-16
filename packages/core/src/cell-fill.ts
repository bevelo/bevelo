// Fill-handle gestures for grid-like cells: same-column hit tolerance,
// inclusive transient previews, release fallback and cancellation without
// commits. An area fill extends a rectangle up, down, left or right. Cell
// values, cloning, coercion, batching and persistence remain host-owned.
//
// @experimental — may change in any minor release.

export { createCellFill } from "./interactions/cell-fill";
export type {
  CellFill,
  CellFillAreaCommit,
  CellFillAreaOptions,
  CellFillAreaPreview,
  CellFillBindOptions,
  CellFillCommit,
  CellFillOptions,
} from "./interactions/cell-fill";
export type { CellFillDirection } from "./foundation/cell-fill";
