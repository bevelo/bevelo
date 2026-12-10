// <bevelo-tree-grid> — strict custom element: a table whose first column is a
// tree, with expand toggles and indentation, row selection and an empty row.
//
// @stable — follows semver.

import { treeGridCellValue, treeGridColumns, treeGridPrimitive } from "@bevelo/core/primitives/tree-grid";
import type { TreeGridColumn, TreeItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

export const UiTreeGridElement = defineStrictElement(treeGridPrimitive, {
  tag: "bevelo-tree-grid",
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, instance, options }) => {
    const columns = treeGridColumns({
      columns: (options.columns ?? []) as readonly TreeGridColumn[],
      items: (options.items ?? []) as readonly TreeItem[],
    });
    const ids = (instance.api as { visibleIds(): readonly string[] }).visibleIds();
    const bodyRows: StrictTreeChild[] =
      ids.length === 0
        ? [part("empty-row", [part("empty-cell", [part("empty-status", asChildren(options.emptyLabel))])], { key: "empty" })]
        : ids.map((id, index) => {
            const address = { index };
            const label = (instance.part("indent", address)?.state as { label?: string } | undefined)?.label ?? "";
            const indent = part("indent", [part("toggle", [], {}, address), part("toggle-placeholder", [], {}, address), label], {}, address);
            const item = (instance.part("row", address)?.state as { item?: TreeItem } | undefined)?.item;
            const cells = columns
              .slice(1)
              .map((column) => part("cell", asChildren(treeGridCellValue(column, item)), { key: `${id}-${column.id}` }, { index, scope: column.id }));
            return part("row", [part("tree-cell", [indent], {}, address), ...cells], { key: id }, address);
          });
    const headers = columns.map((column, index) => part("column", asChildren(column.header), { key: column.id }, { index }));
    const head = part("head", [{ tag: "tr", key: "head-row", attrs: { role: "row" }, children: headers }]);
    return [part("root", [part("caption", asChildren(options.caption)), head, part("body", bodyRows)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tree-grid": InstanceType<typeof UiTreeGridElement>;
  }
}
