import { createCellDeletion } from "@bevelo/core/cell-deletion";

export const cellDeletion = createCellDeletion({
  rows: () => 0,
  columns: () => 0,
  active: () => undefined,
  range: () => undefined,
  commit: () => {},
});
