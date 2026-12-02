// The Vue adapter for `Table` on the headless path: the primitive owns the
// sort/selection machine and the cursor; Vue owns the rows and the focus
// orchestration (movement keys land on the row the tab stop moved to).
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import type { TableCell, TableColumn, TableRow } from "@bevelo/core";
import { tableCellValue, tablePrimitive } from "@bevelo/core/primitives/table";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

const EMPTY_COLUMNS: readonly TableColumn[] = [];
const EMPTY_ROWS: readonly TableRow[] = [];
const EMPTY_IDS: readonly string[] = [];

function cellContent(value: TableCell | undefined): unknown {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  if (isDescriptionList(value)) return descriptionNodes(value) as never;
  return undefined;
}

export const Table = defineComponent({
  name: "Table",
  inheritAttrs: false,
  props: {
    columns: { type: Array, required: false },
    rows: { type: Array, required: false },
    sortedBy: { type: String, required: false },
    sortDirection: { type: String, required: false },
    selection: { type: String, required: false },
    selected: { type: Array, required: false },
    emptyLabel: { type: String, required: false },
    label: { type: String, required: false },
    caption: { type: String, required: false },
    stickyHeader: { type: Boolean, required: false },
    selectionLabel: { type: Function, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(tablePrimitive, () => ({
      columns: (props.columns as readonly TableColumn[] | undefined) ?? EMPTY_COLUMNS,
      rows: (props.rows as readonly TableRow[] | undefined) ?? EMPTY_ROWS,
      sortedBy: props.sortedBy,
      sortDirection: props.sortDirection,
      selection: props.selection,
      selected: (props.selected as readonly string[] | undefined) ?? EMPTY_IDS,
      emptyLabel: props.emptyLabel,
      label: props.label,
      caption: props.caption,
      stickyHeader: props.stickyHeader,
      onSortChange: attrs["onSortChange"],
      onChange: attrs["onChange"],
      onSelectionChange: attrs["onSelectionChange"],
      onActivate: attrs["onActivate"],
      selectionLabel: props.selectionLabel,
    }));

    return () => {
      void handle.revision.value;
      const columns = (props.columns as readonly TableColumn[] | undefined) ?? EMPTY_COLUMNS;
      const rows = (props.rows as readonly TableRow[] | undefined) ?? EMPTY_ROWS;

      const bodyRows: unknown[] = [];
      if (rows.length === 0) {
        const emptyStatus = renderPart(handle as never, "empty-cell", { key: "empty-cell" }, props.emptyLabel);
        bodyRows.push(renderPart(handle as never, "empty-row", { key: "empty" }, [emptyStatus]));
      } else {
        rows.forEach((row, index) => {
          const address = { index };
          const checkbox = renderPart(handle as never, "row-selection", { key: `${row.id}-sel` }, undefined, address);
          const selectionCell = renderPart(handle as never, "selection-cell", { key: `${row.id}-selcell` }, [checkbox], address);
          const cells = columns.map((column, columnIndex) => {
            const value = tableCellValue(row, column, columnIndex);
            return renderPart(handle as never, "cell", { key: `${row.id}-${column.id}` }, cellContent(value) as never, {
              index,
              scope: column.id,
            });
          });
          bodyRows.push(
            renderPart(
              handle as never,
              "row",
              { key: row.id },
              [h(Fragment, null, [selectionCell, ...(cells as never[])] as never)],
              address,
            ),
          );
        });
      }

      const selectAll = renderPart(handle as never, "select-all", { key: "select-all" });
      const selectionHeader = renderPart(handle as never, "selection-header", { key: "selhead" }, [selectAll]);
      const headerCells = columns.map((column, index) => {
        const address = { index };
        const sortButton = renderPart(handle as never, "sort-button", { key: `${column.id}-sort` }, column.header as never, address);
        return renderPart(handle as never, "column", { key: column.id },
          column.sortable === true ? [sortButton] : (column.header as never), address);
      });
      const head = renderPart(handle as never, "head", { key: "head" }, [
        h("tr", null, [selectionHeader, ...(headerCells as never[])]),
      ]);
      const body = renderPart(handle as never, "body", { key: "body" }, bodyRows as never);
      const captionPart = renderPart(handle as never, "caption", { key: "caption" }, props.caption);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key.startsWith("on") && ["onSortChange", "onChange", "onSelectionChange", "onActivate"].includes(key)) continue;
        if (key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [captionPart, head, body] as never),
      ]);
    };
  },
});

/** Props for `Table`. */
export type TableProps = InstanceType<typeof Table>["$props"];
