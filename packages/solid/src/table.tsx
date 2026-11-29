// The Solid adapter for the table primitive.
//
// The primitive owns the roving row cursor, the keyboard, the selection
// arithmetic, the sort cycle and every attribute; Solid owns every element. This
// is the same split React's ../react/src/table.tsx documents in full, with Solid's
// idioms: the component body runs once, so the element tree each part renders is
// built once too, and the host's data reaches it through memos and `<For>`.
// Rebuilding a part's children inside the props accessor would create a second
// copy of the nodes on every state change (the accessor is read more than once
// per render), which is why the JSX here is created at setup.
//
// Markup is the view-based component's: `table[role=table|grid]` with a caption,
// a thead band, a tbody, one `tr[data-row]` per row, a `th[scope=col]` per column
// with a sort button inside a sortable one, the selection column's
// `span[role=checkbox]` controls, and the `role=status` empty cell.
//
// What stays here is the DOM the kernel cannot have (plan W1-11): after a
// movement key the wrapper focuses the row whose `data-row` is the new cursor, and
// a row press focuses its own element once the primitive has decided the press
// was the row's.
//
// `onChange` and the older `onSelectionChange` are folded by the kernel.
//
// @stable — follows semver.

import { For, Show, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type {
  Child,
  TableCell,
  TableColumn,
  TableRow,
  TableSelectionMode,
  TableSort,
} from "@ui-kit/core";
import {
  tableCellValue,
  tablePrimitive,
} from "@ui-kit/core/primitives/table";
import { tablePressBelongsToRow } from "@ui-kit/dom";
import type {
  PrimitiveTableApi,
  PrimitiveTableOptions,
  PrimitiveTableState,
} from "@ui-kit/core/primitives/table";
import { childNodes } from "./description";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

/** The root's part state, as a render function sees it. */
export interface TablePartState {
  readonly selection: TableSelectionMode;
  readonly label: string;
  readonly caption: string;
  readonly empty: boolean;
  readonly focused: string | undefined;
}

type Handle = HeadlessHandle<PrimitiveTableOptions, PrimitiveTableState, PrimitiveTableApi>;

export type TableProps = {
  /** The columns, in render order. Ids must be unique. */
  columns?: readonly TableColumn[];
  /** The rows, in render order. Ids must be unique. */
  rows?: readonly TableRow[];
  /** Id of the sorted column, or "" for none. The table never sorts by itself. */
  sortedBy?: string;
  /** The direction the host sorted `sortedBy` in. */
  sortDirection?: "asc" | "desc";
  /** Reports the sort the next press asks for, or undefined for "no sort". */
  onSortChange?: (sort: TableSort | undefined) => void;
  /** Whether rows can be selected, and how many at once. */
  selection?: TableSelectionMode;
  /** The host's selected ids; reported on, never changed here. */
  selected?: readonly string[];
  /** Reports the next selection, in row order. */
  onChange?: (ids: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onSelectionChange?: (ids: string[]) => void;
  /** What the empty state says. */
  emptyLabel?: string;
  /** Accessible name of the table. Hosts should pass one. */
  label?: string;
  /** A visible caption; it also names the table when `label` is absent. */
  caption?: string;
  /** Whether the header band sticks to the top of its scroll container. */
  stickyHeader?: boolean;
  /** Reports a row the user activated by double click or Enter. */
  onActivate?: (id: string) => void;
  /** The accessible name of a row's selection control, used verbatim. */
  selectionLabel?: (row: TableRow, index: number) => string;
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<TablePartState>;
  /** The table element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OWNED = [
  "columns",
  "rows",
  "sortedBy",
  "sortDirection",
  "onSortChange",
  "selection",
  "selected",
  "onChange",
  "onSelectionChange",
  "emptyLabel",
  "label",
  "caption",
  "stickyHeader",
  "onActivate",
  "selectionLabel",
  "render",
  "ref",
] as const;

// One identity per empty list: a fresh `[]` on every read would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_COLUMNS: readonly TableColumn[] = [];
const EMPTY_ROWS: readonly TableRow[] = [];
const EMPTY_IDS: readonly string[] = [];

/** The movement keys the adapter follows with DOM focus; the primitive owns them. */
const FOCUS_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** A cell's content: a string is text, a Child[] renders as the kit's markup. */
function cellContent(value: TableCell | undefined): JSX.Element {
  if (value === undefined) return undefined as unknown as JSX.Element;
  if (typeof value === "string") return value;
  return childNodes(value as readonly Child[]) as JSX.Element;
}

/** One data cell: the primitive's `td`, content from the host's data once. */
function TableDataCell(props: {
  readonly handle: Handle;
  readonly row: TableRow;
  readonly rowIndex: number;
  readonly column: TableColumn;
  readonly columnIndex: number;
}): JSX.Element {
  const content = cellContent(tableCellValue(props.row, props.column, props.columnIndex));
  return usePart(
    props.handle as never,
    "cell",
    () => ({ children: content }),
    undefined,
    { index: props.rowIndex, scope: props.column.id },
  );
}

/** One body row: the selection cell, the data cells and the row's own press. */
function TableBodyRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly row: TableRow;
  readonly columns: readonly TableColumn[];
}): JSX.Element {
  const address = { index: props.index };
  const checkbox = usePart(props.handle as never, "row-selection", {}, undefined, address);
  const selectionCell = usePart(
    props.handle as never,
    "selection-cell",
    () => ({ children: checkbox }),
    undefined,
    address,
  );
  const cells = props.columns.map((column, columnIndex) => (
    <TableDataCell
      handle={props.handle}
      row={props.row}
      rowIndex={props.index}
      column={column}
      columnIndex={columnIndex}
    />
  ));
  const content = (
    <>
      {selectionCell}
      {cells}
    </>
  );
  return usePart(
    props.handle as never,
    "row",
    () => ({
      children: content,
      // Runs after the primitive's own click (kit first, host second): it has
      // moved the cursor when the press belonged to the row, and this focuses
      // the element the event came from.
      onClick: (event: MouseEvent) => {
        if (!tablePressBelongsToRow(event)) return;
        (event.currentTarget as HTMLElement | null)?.focus();
      },
    }),
    undefined,
    address,
  );
}

/** One header cell: a sort button inside a sortable column, the label otherwise. */
function TableHeaderCell(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly column: TableColumn;
}): JSX.Element {
  const address = { index: props.index };
  const sortButton = usePart(
    props.handle as never,
    "sort-button",
    () => ({ children: props.column.header }),
    undefined,
    address,
  );
  const content = props.column.sortable === true ? sortButton : props.column.header;
  return usePart(
    props.handle as never,
    "column",
    () => ({ children: content }),
    undefined,
    address,
  );
}

export function Table(props: TableProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const options = () => ({
    columns: local.columns ?? EMPTY_COLUMNS,
    rows: local.rows ?? EMPTY_ROWS,
    sortedBy: local.sortedBy ?? "",
    sortDirection: local.sortDirection ?? "asc",
    selection: local.selection ?? "none",
    selected: local.selected ?? EMPTY_IDS,
    emptyLabel: local.emptyLabel ?? "No rows",
    label: local.label ?? "",
    caption: local.caption ?? "",
    stickyHeader: local.stickyHeader !== false,
    pressBelongsToRow: tablePressBelongsToRow,
    ...(local.onSortChange === undefined ? {} : { onSortChange: local.onSortChange }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onSelectionChange === undefined
      ? {}
      : { onSelectionChange: local.onSelectionChange }),
    ...(local.onActivate === undefined ? {} : { onActivate: local.onActivate }),
    ...(local.selectionLabel === undefined ? {} : { selectionLabel: local.selectionLabel }),
  });

  const handle = usePrimitive(tablePrimitive, options);

  let root: HTMLTableElement | undefined;

  // The primitive moved the tab stop; focus its row. Found by data attribute
  // because Solid has not necessarily re-rendered the row's tabindex yet.
  const focusMovingRow = (event: KeyboardEvent): void => {
    if (!FOCUS_KEYS.has(event.key)) return;
    if (!event.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined || root === undefined) return;
    for (const candidate of root.querySelectorAll<HTMLElement>("[data-row]")) {
      if (candidate.getAttribute("data-row") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const columns = (): readonly TableColumn[] => local.columns ?? EMPTY_COLUMNS;
  const rows = (): readonly TableRow[] => local.rows ?? EMPTY_ROWS;

  const headerCells = createMemo(() =>
    columns().map((column, index) => (
      <TableHeaderCell handle={handle as unknown as Handle} index={index} column={column} />
    )),
  );
  const bodyRows = (): JSX.Element => (
    <For each={rows()}>
      {(row, index) => (
        <TableBodyRow
          handle={handle as unknown as Handle}
          index={index()}
          row={row}
          columns={columns()}
        />
      )}
    </For>
  );

  const selectAll = usePart(handle as never, "select-all", {});
  const selectionHeader = usePart(handle as never, "selection-header", () => ({
    children: selectAll,
  }));

  // Every part's children are created once; the reactive readers inside them
  // (`headerCells()`, `bodyRows()`) update in place instead of being rebuilt.
  const headerRow = (
    <tr>
      {selectionHeader}
      {headerCells()}
    </tr>
  );

  // The table primitive's empty state is `empty-row` wrapping an `empty-cell`
  // (role=status) that carries the label. Both exist unconditionally; `when`
  // decides whether they render.
  const emptyCell = usePart(handle as never, "empty-cell", () => ({
    children: local.emptyLabel ?? "No rows",
  }));
  const emptyRow = usePart(handle as never, "empty-row", () => ({ children: emptyCell }));
  const bodyContent = (
    <>
      <Show when={rows().length === 0}>{emptyRow}</Show>
      {bodyRows()}
    </>
  );

  const head = usePart(handle as never, "head", () => ({ children: headerRow }));
  const body = usePart(handle as never, "body", () => ({ children: bodyContent }));
  const captionText = createMemo(() => local.caption ?? "");
  const captionPart = usePart(handle as never, "caption", () => ({ children: captionText() }));
  const rootChildren = (
    <>
      {captionPart}
      {head}
      {body}
    </>
  );

  return usePart<TablePartState>(
    handle,
    "root",
    () => {
      const hostRef = local.ref as
        | ((node: HTMLTableElement | null) => void)
        | { current: HTMLTableElement | null }
        | null
        | undefined;
      return {
        ...element,
        ref: (node: HTMLTableElement | null) => {
          root = node ?? undefined;
          if (typeof hostRef === "function") {
            hostRef(node);
          } else if (hostRef !== null && hostRef !== undefined && typeof hostRef === "object") {
            hostRef.current = node;
          }
        },
        onKeyDown: focusMovingRow,
        children: rootChildren,
      };
    },
    local.render,
  );
}
