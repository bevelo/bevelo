// The Vue adapter for `TreeGrid` on the headless path: the primitive owns the
// expansion/selection machine, the visible run and the column math; Vue owns
// the table and the focus orchestration (keys move the cursor, focus follows).
//
// @stable — follows semver.

import { defineComponent, ref, h, Fragment } from "vue";
import type { TreeGridColumn, TreeItem } from "@ui-kit/core";
import { treeGridCellValue, treeGridColumns, treeGridPrimitive } from "@ui-kit/core/primitives/tree-grid";
import { treeGridPressBelongsToRow } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes, isDescriptionList } from "./describe";

const EMPTY_COLUMNS: readonly TreeGridColumn[] = [];
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

export const TreeGrid = defineComponent({
  name: "TreeGrid",
  inheritAttrs: false,
  props: {
    columns: { type: Array, required: false },
    items: { type: Array, required: false },
    expanded: { type: Array, required: false },
    defaultExpanded: { type: Array, required: false },
    selection: { type: String, default: "none" },
    selected: { type: Array, required: false },
    label: { type: String, default: "" },
    caption: { type: String, default: "" },
    stickyHeader: { type: Boolean, default: true },
    emptyLabel: { type: String, default: "No rows" },
    indent: { type: Number, default: 16 },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(treeGridPrimitive, () => ({
      columns: (props.columns as readonly TreeGridColumn[] | undefined) ?? EMPTY_COLUMNS,
      items: (props.items as readonly TreeItem[] | undefined) ?? EMPTY_ITEMS,
      expanded: props.expanded as readonly string[] | undefined,
      defaultExpanded: (props.defaultExpanded as readonly string[] | undefined) ?? EMPTY_IDS,
      selection: props.selection,
      selected: props.selected as readonly string[] | undefined,
      label: props.label,
      caption: props.caption,
      stickyHeader: props.stickyHeader,
      emptyLabel: props.emptyLabel,
      indent: props.indent,
      pressBelongsToRow: treeGridPressBelongsToRow,
      onExpandedChange: attrs["onExpandedChange"],
      onChange: attrs["onChange"],
      onSelectionChange: attrs["onSelectionChange"],
    }));
    const api = handle.api as { visibleIds(): readonly string[] };
    const focusedId = (): string | undefined =>
      (handle.instance as { get(): { focused?: string } }).get().focused;

    const root = ref<HTMLElement | null>(null);
    const focusMovingRow = (event: KeyboardEvent): void => {
      if (!event.defaultPrevented) return;
      const id = focusedId();
      if (id === undefined) return;
      const node = root.value;
      if (node === null) return;
      for (const candidate of node.querySelectorAll<HTMLElement>("[data-id]")) {
        if (candidate.getAttribute("data-id") === id) {
          candidate.focus();
          return;
        }
      }
    };

    return () => {
      void handle.revision.value;
      const columns = (props.columns as readonly TreeGridColumn[] | undefined) ?? EMPTY_COLUMNS;
      const items = (props.items as readonly TreeItem[] | undefined) ?? EMPTY_ITEMS;
      const effectiveColumns = treeGridColumns({ columns, items });
      const dataColumns = effectiveColumns.slice(1);

      const rowIds = api.visibleIds();
      const bodyRows: unknown[] = [];
      if (rowIds.length === 0) {
        const emptyStatus = renderPart(handle as never, "empty-status", { key: "empty-status" }, props.emptyLabel);
        const emptyCell = renderPart(handle as never, "empty-cell", { key: "empty-cell" }, [emptyStatus]);
        bodyRows.push(renderPart(handle as never, "empty-row", { key: "empty" }, [emptyCell]));
      } else {
        rowIds.forEach((id, index) => {
          const address = { index };
          const toggle = renderPart(handle as never, "toggle", { key: `${id}-toggle` }, undefined, address);
          const placeholder = renderPart(handle as never, "toggle-placeholder", { key: `${id}-ph` }, undefined, address);
          const indentState = (handle.part("indent" as never, address as never)?.state ?? {}) as { label?: string };
          const indentPart = renderPart(handle as never, "indent", { key: `${id}-indent` }, [
            h(Fragment, null, [toggle, placeholder, indentState.label ?? ""] as never),
          ], address);
          const treeCell = renderPart(handle as never, "tree-cell", { key: `${id}-tree` }, [indentPart], address);
          const rowState = (handle.part("row" as never, address as never)?.state ?? {}) as { item?: TreeItem };
          const cells = dataColumns.map((column) => {
            const value = treeGridCellValue(column, rowState.item);
            const content =
              value === undefined ? undefined
              : typeof value === "string" ? value
              : isDescriptionList(value) ? (descriptionNodes(value) as never)
              : undefined;
            return renderPart(handle as never, "cell", { key: `${id}-${column.id}` }, content, {
              index,
              scope: column.id,
            });
          });
          bodyRows.push(
            renderPart(handle as never, "row", {
              key: id,
              onClick: (event: { target: EventTarget | null; currentTarget: HTMLElement }) => {
                if (!treeGridPressBelongsToRow(event)) return;
                if (focusedId() !== id) return;
                event.currentTarget.focus();
              },
            }, [h(Fragment, null, [treeCell, ...(cells as never[])] as never)], address),
          );
        });
      }

      const headerCells = effectiveColumns.map((column, index) =>
        renderPart(handle as never, "column", { key: column.id }, column.header as never, { index }),
      );
      const head = renderPart(handle as never, "head", { key: "head" }, [
        h("tr", { role: "row" }, headerCells as never),
      ]);
      const body = renderPart(handle as never, "body", { key: "body" }, bodyRows as never);
      const captionPart = renderPart(handle as never, "caption", { key: "caption" }, props.caption);

      const host: Record<string, unknown> = {
        ref: (node: unknown) => {
          root.value = node as HTMLElement | null;
        },
        onKeydown: focusMovingRow,
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onExpandedChange" || key === "onChange" || key === "onSelectionChange" || key === "ref") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [captionPart, head, body] as never),
      ]);
    };
  },
});

/** Props for `TreeGrid`. */
export type TreeGridProps = InstanceType<typeof TreeGrid>["$props"];
