// Delete-key clearing for grid-like cell selections: normalized row-major
// logical target geometry, text-entry refusal and nested-grid ownership. Cell
// eligibility, cleared values, commits, persistence and undo grouping remain
// host-owned.
//
// @experimental — may change in any minor release.

export { createCellDeletion } from "./interactions/cell-deletion";
export type {
  CellDeletion,
  CellDeletionCommit,
  CellDeletionEvent,
  CellDeletionOptions,
} from "./interactions/cell-deletion";
