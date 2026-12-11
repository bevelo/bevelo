import { createCellFill } from "@bevelo/core/cell-fill";

export const cellFill = createCellFill({
  rows: () => 0,
  columns: () => 0,
  source: () => undefined,
  commit: () => {},
});
