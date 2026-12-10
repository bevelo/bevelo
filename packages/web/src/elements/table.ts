// <bevelo-table> — strict custom element: a data table with an optional caption,
// sortable column headers, row selection checkboxes and an empty row. Cells
// are strings or description lists; `bevelo-sort-change`, `bevelo-change` (the
// selection) and `bevelo-activate` report what the user did.
//
// @stable — follows semver.

import { tableCellValue, tablePrimitive } from "@bevelo/core/primitives/table";
import type { TableColumn, TableRow } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

export const UiTableElement = defineStrictElement(tablePrimitive, {
  tag: "bevelo-table",
  events: {
    onSortChange: "bevelo-sort-change",
    onChange: "bevelo-change",
    onActivate: "bevelo-activate",
  },
  compose: ({ part, options }) => {
    const columns = (options.columns ?? []) as readonly TableColumn[];
    const rows = (options.rows ?? []) as readonly TableRow[];
    const bodyRows: StrictTreeChild[] =
      rows.length === 0
        ? [part("empty-row", [part("empty-cell", asChildren(options.emptyLabel))], { key: "empty" })]
        : rows.map((row, index) => {
            const address = { index };
            const selection = part("selection-cell", [part("row-selection", [], {}, address)], {}, address);
            const cells = columns.map((column, columnIndex) =>
              part("cell", asChildren(tableCellValue(row, column, columnIndex)), { key: `${row.id}-${column.id}` }, { index, scope: column.id }),
            );
            return part("row", [selection, ...cells], { key: row.id }, address);
          });
    const headers = columns.map((column, index) => {
      const header = asChildren(column.header);
      return part("column", column.sortable === true ? [part("sort-button", header, {}, { index })] : header, { key: column.id }, { index });
    });
    const head = part("head", [{ tag: "tr", key: "head-row", children: [part("selection-header", [part("select-all")]), ...headers] }]);
    return [part("root", [part("caption", asChildren(options.caption)), head, part("body", bodyRows)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-table": InstanceType<typeof UiTableElement>;
  }
}
