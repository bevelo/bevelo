import { createCellClipboard } from "@bevelo/core/cell-clipboard";

export const cellClipboard = createCellClipboard({
  rows: () => 0,
  columns: () => 0,
  active: () => undefined,
  range: () => undefined,
  read: () => "",
});
