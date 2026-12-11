// Fill-handle gestures for grid-like cells: same-column hit tolerance,
// inclusive transient previews, release fallback and cancellation without
// commits. Cell values, cloning, coercion, batching and persistence remain
// host-owned.
//
// @experimental — may change in any minor release.

export { createCellFill } from "./interactions/cell-fill";
export type {
  CellFill,
  CellFillBindOptions,
  CellFillCommit,
  CellFillOptions,
} from "./interactions/cell-fill";
