/**
 * @stable
 */
import { createElement, Fragment, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type {
  Child,
  Description,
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
import { reactAttributes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the table.
//
// The primitive owns the state the table has always owned — which row carries
// the roving tab stop — plus the keyboard model, the selection arithmetic, the
// sort cycle and every attribute. Sorting and selection stay the host's: the
// primitive reports `onSortChange`/`onChange` and renders `sortedBy`/`selected`
// as it received them, so no second copy of the host's state can drift.
//
// What stays here is the DOM the kernel cannot have (plan W1-11): after a
// movement key the primitive has already moved the tab stop, and this wrapper
// focuses the row whose `data-row` is the new cursor. A row press focuses
// `event.currentTarget` itself once the primitive has decided the press was the
// row's (a press on a control inside a cell belongs to that control).
//
// Markup is the view-based component's own: `table[role=table|grid]` with a
// caption, a thead band, a tbody, one `tr[data-row]` per row, a `th[scope=col]`
// per column with a sort button inside a sortable one, the selection column's
// `span[role=checkbox]` controls, and the `role=status` empty cell.
//
// `onChange` and the older `onSelectionChange` are folded by the kernel, so a
// host writes either and gets one call per gesture.
//
// `ref` receives the table element (the primitive has no instance to hand out);
// `render` replaces the root's element.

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
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TablePartState>, TablePartState>;
  /** The table element. */
  ref?: Ref<HTMLTableElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

// One identity per empty list: a fresh `[]` on every render would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_COLUMNS: readonly TableColumn[] = [];
const EMPTY_ROWS: readonly TableRow[] = [];
const EMPTY_IDS: readonly string[] = [];

/**
 * A cell's content: a string is text, a Child[] renders as the kit's markup.
 *
 * This is the description channel a host builds cells with, and its listeners
 * have to work — an actions column of description buttons is the documented use
 * of `column.cell`. `./describe`'s server renderer deliberately drops `on` (the
 * live instance owns the listeners in the view-based path), so this wrapper wires
 * them itself: natively, on the node a ref hands over, which is the same listener
 * the kit's renderer would have called and needs no translation table.
 */
function cellContent(value: TableCell | undefined): ReactNode {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  return value.map((child, index) => cellNode(child, index));
}

function cellNode(child: Child, key: number | string): ReactNode {
  if (child === null || child === undefined || child === false) return null;
  if (typeof child === "string" || typeof child === "number") return child;
  return cellDescription(child, key);
}

function cellDescription(description: Description, key?: number | string): ReactNode {
  const nodeKey = description.key ?? key;
  const props: Record<string, unknown> = {
    ...reactAttributes(description.tag, description.attrs),
    ...(nodeKey === undefined ? {} : { key: nodeKey }),
  };
  const listeners = description.on ?? {};
  if (Object.keys(listeners).length > 0) {
    let attached: { node: Element; type: string; handler: (event: Event) => void }[] = [];
    const detach = (): void => {
      for (const entry of attached) {
        entry.node.removeEventListener(entry.type, entry.handler);
      }
      attached = [];
    };
    props["ref"] = (node: Element | null): void => {
      detach();
      if (node === null) return;
      for (const [type, handler] of Object.entries(listeners)) {
        node.addEventListener(type, handler);
        attached.push({ node, type, handler });
      }
    };
  }
  const children = description.children ?? [];
  if (children.length === 0) return createElement(description.tag, props);
  return createElement(
    description.tag,
    props,
    children.map((nested, index) => cellNode(nested, index)),
  );
}

/**
 * One data cell: the primitive's `td`, the host's content inside it.
 *
 * The value comes from `tableCellValue`, the same function the primitive
 * documents, so a host `column.cell` callback runs once per render — the
 * primitive's own part carries attributes, not content.
 */
function TableDataCell(props: {
  readonly handle: Handle;
  readonly row: TableRow;
  readonly rowIndex: number;
  readonly column: TableColumn;
  readonly columnIndex: number;
}): ReactNode {
  const value = tableCellValue(props.row, props.column, props.columnIndex);
  return usePart(
    props.handle as never,
    "cell",
    { children: cellContent(value) },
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
}): ReactNode {
  const address = { index: props.index };
  const checkbox = usePart(props.handle as never, "row-selection", {}, undefined, address);
  const selectionCell = usePart(
    props.handle as never,
    "selection-cell",
    { children: checkbox },
    undefined,
    address,
  );
  const cells = props.columns.map((column, columnIndex) =>
    createElement(TableDataCell, {
      key: column.id,
      handle: props.handle,
      row: props.row,
      rowIndex: props.index,
      column,
      columnIndex,
    }),
  );
  return usePart(
    props.handle as never,
    "row",
    {
      children: createElement(Fragment, null, selectionCell, cells),
      // Runs after the primitive's own click (kit first, host second): the
      // primitive has set the cursor when the press belonged to the row, and
      // this focuses the row element the event came from.
      onClick: (event: { readonly target: EventTarget | null; readonly currentTarget: EventTarget & HTMLElement }) => {
        if (!tablePressBelongsToRow(event)) return;
        event.currentTarget.focus();
      },
    },
    undefined,
    address,
  );
}

/** One header cell: a sort button inside a sortable column, the label otherwise. */
function TableHeaderCell(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly column: TableColumn;
}): ReactNode {
  const address = { index: props.index };
  const sortButton = usePart(
    props.handle as never,
    "sort-button",
    { children: props.column.header },
    undefined,
    address,
  );
  return usePart(
    props.handle as never,
    "column",
    { children: props.column.sortable === true ? sortButton : props.column.header },
    undefined,
    address,
  );
}

/** The movement keys the adapter follows with DOM focus; the primitive owns them. */
const FOCUS_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export function Table(props: TableProps): ReactElement {
  const {
    columns = EMPTY_COLUMNS,
    rows = EMPTY_ROWS,
    sortedBy = "",
    sortDirection = "asc",
    onSortChange,
    selection = "none",
    selected = EMPTY_IDS,
    onChange,
    onSelectionChange,
    emptyLabel = "No rows",
    label = "",
    caption = "",
    stickyHeader = true,
    onActivate,
    selectionLabel,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(tablePrimitive, {
    columns,
    rows,
    sortedBy,
    sortDirection,
    selection,
    selected,
    emptyLabel,
    label,
    caption,
    stickyHeader,
    pressBelongsToRow: tablePressBelongsToRow,
    ...(onSortChange === undefined ? {} : { onSortChange }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onSelectionChange === undefined ? {} : { onSelectionChange }),
    ...(onActivate === undefined ? {} : { onActivate }),
    ...(selectionLabel === undefined ? {} : { selectionLabel }),
  });

  const root = useRef<HTMLTableElement | null>(null);
  const mergedRef = (node: HTMLTableElement | null): void => {
    root.current = node;
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined) {
      (hostRef as { current: HTMLTableElement | null }).current = node;
    }
  };

  // The primitive moved the tab stop; React has not necessarily re-rendered the
  // row's tabindex yet, so the target is found by its data attribute rather than
  // by [tabindex="0"].
  const focusMovingRow = (event: {
    readonly key: string;
    readonly nativeEvent: Event;
  }): void => {
    if (!FOCUS_KEYS.has(event.key)) return;
    if (!event.nativeEvent.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined) return;
    const node = root.current;
    if (node === null) return;
    for (const candidate of node.querySelectorAll<HTMLElement>("[data-row]")) {
      if (candidate.getAttribute("data-row") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const selectAll = usePart(handle as never, "select-all", {});
  const selectionHeader = usePart(
    handle as never,
    "selection-header",
    { children: selectAll },
  );

  const headerCells = columns.map((column, index) =>
    createElement(TableHeaderCell, {
      key: column.id,
      handle: handle as unknown as Handle,
      index,
      column,
    }),
  );

  // Both empty parts are read unconditionally — `when` decides whether they
  // render — so the hook order does not depend on the row count.
  const emptyStatus = usePart(handle as never, "empty-cell", {
    key: "empty-cell",
    children: emptyLabel,
  });
  const emptyRow = usePart(handle as never, "empty-row", {
    key: "empty",
    children: emptyStatus,
  });
  const bodyRows =
    rows.length === 0
      ? [emptyRow]
      : rows.map((row, index) =>
        createElement(TableBodyRow, {
          key: row.id,
          handle: handle as unknown as Handle,
          index,
          row,
          columns,
        }),
      );

  const head = usePart(
    handle as never,
    "head",
    { children: createElement("tr", null, selectionHeader, headerCells) },
  );
  const body = usePart(handle as never, "body", { children: bodyRows });
  const captionPart = usePart(handle as never, "caption", { children: caption });

  return usePart(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref: mergedRef,
      onKeyDown: focusMovingRow,
      children: createElement(Fragment, null, captionPart, head, body),
    },
    render as never,
  ) as ReactElement;
}

Table.displayName = "table";

export { TableRoot, TableCaption, TableHead, TableBody } from "./table-parts";
export type { TableRootProps } from "./table-parts";
