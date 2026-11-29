/**
 * @stable
 */
import { createElement, Fragment, useRef } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { TreeGridColumn, TreeItem } from "@ui-kit/core";
import {
  treeGridCellValue,
  treeGridColumns,
  treeGridPrimitive,
} from "@ui-kit/core/primitives/tree-grid";
import { treeGridPressBelongsToRow } from "@ui-kit/dom";
import type {
  PrimitiveTreeGridApi,
  PrimitiveTreeGridOptions,
  PrimitiveTreeGridSelection,
  PrimitiveTreeGridState,
} from "@ui-kit/core/primitives/tree-grid";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the tree-grid.
//
// The primitive owns the flattened rows (the same `flattenTree` the tree
// renders), the expansion set and the selection set with their controlled and
// uncontrolled halves, the roving cursor, the keyboard and every attribute. The
// row press and the twisty are two different gestures in the primitive: a press
// chooses a row and moves the cursor, the twisty only opens or closes.
//
// What stays here is the DOM the kernel cannot have (plan W1-11): after a key the
// primitive has moved the cursor, and this wrapper focuses the row whose
// `data-id` is the new cursor. The twisty stops propagation in the primitive, so
// the row's own click never runs for it.
//
// Markup is the view-based component's own: `table[role=treegrid]`, the caption
// and header band, one `tr[role=row]` per visible row with aria-level and
// aria-expanded, the first column's `td[role=gridcell]` holding the indent span,
// the twisty `button[data-toggle]` (or its alignment placeholder) and the label,
// then one `td[role=gridcell]` per remaining column. An empty grid renders the
// `role=status` cell instead.
//
// `ref` receives the table element; `render` replaces the root's element.

/** The root's part state, as a render function sees it. */
export interface TreeGridPartState {
  readonly selection: PrimitiveTreeGridSelection;
  readonly label: string;
  readonly caption: string;
  readonly expanded: string[];
  readonly selected: string[];
}

type Handle = HeadlessHandle<
  PrimitiveTreeGridOptions,
  PrimitiveTreeGridState,
  PrimitiveTreeGridApi
>;

export type TreeGridProps = {
  /** The column grid over the tree. The first column renders the tree itself. */
  columns?: readonly TreeGridColumn[];
  /** The tree data. The component renders the visible part of it. */
  items?: readonly TreeItem[];
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded?: readonly string[];
  /** What is expanded when the host does not control it. */
  defaultExpanded?: readonly string[];
  /** Whether rows can be selected, and how many at once. */
  selection?: PrimitiveTreeGridSelection;
  /** The host's selected ids. A present value makes selection controlled. */
  selected?: readonly string[];
  /** Accessible name of the grid. */
  label?: string;
  /** Visible caption under the grid. */
  caption?: string;
  /** Releases the host's sticky header styles; the component only reports it. */
  stickyHeader?: boolean;
  /** Text of the empty state row. */
  emptyLabel?: string;
  /** Indentation per level, in pixels, applied to the first column. */
  indent?: number;
  /** Reports the next expanded ids; the host owns what follows. */
  onExpandedChange?: (ids: string[]) => void;
  /** Reports the next selected ids; the host owns what follows. */
  onChange?: (ids: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onSelectionChange?: (ids: string[]) => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<TreeGridPartState>, TreeGridPartState>;
  /** The table element. */
  ref?: Ref<HTMLTableElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

// One identity per empty list: a fresh `[]` on every render would look like a
// changed option to the kernel's `update` and renotify without end.
const EMPTY_COLUMNS: readonly TreeGridColumn[] = [];
const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_IDS: readonly string[] = [];

/** One data cell after the tree column; the content is the column's cell seam. */
function TreeGridDataCell(props: {
  readonly handle: Handle;
  readonly rowIndex: number;
  readonly item: TreeItem | undefined;
  readonly column: TreeGridColumn;
}): ReactNode {
  // One call per cell per render: the primitive's own part carries attributes,
  // not content, so a host `column.cell` callback is never run twice.
  const value = treeGridCellValue(props.column, props.item);
  const content =
    value === undefined ? undefined : typeof value === "string" ? value : descriptionNodes(value);
  return usePart(
    props.handle as never,
    "cell",
    { children: content },
    undefined,
    { index: props.rowIndex, scope: props.column.id },
  );
}

/** One body row: the tree column, the twisty and the label, then the data cells. */
function TreeGridRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
  readonly columns: readonly TreeGridColumn[];
}): ReactNode {
  const address = { index: props.index };
  const toggle = usePart(props.handle as never, "toggle", {}, undefined, address);
  const placeholder = usePart(props.handle as never, "toggle-placeholder", {}, undefined, address);
  const indent = usePart<{ label: string }>(
    props.handle as never,
    "indent",
    {
      children: (partState: { readonly label: string }) =>
        createElement(Fragment, null, toggle, placeholder, partState.label),
    },
    undefined,
    address,
  );
  const treeCell = usePart(
    props.handle as never,
    "tree-cell",
    { children: indent },
    undefined,
    address,
  );
  // The row's item: the primitive's row state carries it, so the adapter does
  // not have to walk the host's tree a second time.
  const rowState = props.handle.part("row", address)?.state as
    | { readonly item?: TreeItem }
    | undefined;
  const item = rowState?.item;
  const cells = props.columns.map((column) =>
    createElement(TreeGridDataCell, {
      key: column.id,
      handle: props.handle,
      rowIndex: props.index,
      item,
      column,
    }),
  );
  return usePart(
    props.handle as never,
    "row",
    {
      children: createElement(Fragment, null, treeCell, cells),
      // Runs after the primitive's own click: it has moved the cursor when the
      // press belonged to an enabled row, and this focuses the row element.
      onClick: (event: {
        readonly target: EventTarget | null;
        readonly currentTarget: EventTarget & HTMLElement;
      }) => {
        if (!treeGridPressBelongsToRow(event)) return;
        if (props.handle.instance.get().focused !== props.id) return;
        event.currentTarget.focus();
      },
    },
    undefined,
    address,
  );
}

/** One header cell. */
function TreeGridHeaderCell(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly column: TreeGridColumn;
}): ReactNode {
  return usePart(
    props.handle as never,
    "column",
    { children: props.column.header },
    undefined,
    { index: props.index },
  );
}

export function TreeGrid(props: TreeGridProps): ReactElement {
  const {
    columns = EMPTY_COLUMNS,
    items = EMPTY_ITEMS,
    expanded,
    defaultExpanded = EMPTY_IDS,
    selection = "none",
    selected,
    label = "",
    caption = "",
    stickyHeader = true,
    emptyLabel = "No rows",
    indent = 16,
    onExpandedChange,
    onChange,
    onSelectionChange,
    className,
    style,
    render,
    ref: hostRef,
    ...element
  } = props;

  const handle = usePrimitive(treeGridPrimitive, {
    columns,
    items,
    ...(expanded === undefined ? {} : { expanded }),
    defaultExpanded,
    selection,
    ...(selected === undefined ? {} : { selected }),
    label,
    caption,
    stickyHeader,
    emptyLabel,
    indent,
    pressBelongsToRow: treeGridPressBelongsToRow,
    ...(onExpandedChange === undefined ? {} : { onExpandedChange }),
    ...(onChange === undefined ? {} : { onChange }),
    ...(onSelectionChange === undefined ? {} : { onSelectionChange }),
  });

  const effectiveColumns = treeGridColumns({ columns, items });
  const dataColumns = effectiveColumns.slice(1);

  const root = useRef<HTMLTableElement | null>(null);
  const mergedRef = (node: HTMLTableElement | null): void => {
    root.current = node;
    if (typeof hostRef === "function") {
      hostRef(node);
    } else if (hostRef !== null && hostRef !== undefined) {
      (hostRef as { current: HTMLTableElement | null }).current = node;
    }
  };

  // The primitive moved the cursor; focus its row. Found by data attribute
  // because React may not have re-rendered the rows' tabindex yet.
  const focusMovingRow = (event: { readonly nativeEvent: Event }): void => {
    if (!event.nativeEvent.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined) return;
    const node = root.current;
    if (node === null) return;
    for (const candidate of node.querySelectorAll<HTMLElement>("[data-id]")) {
      if (candidate.getAttribute("data-id") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const headerCells = effectiveColumns.map((column, index) =>
    createElement(TreeGridHeaderCell, {
      key: column.id,
      handle: handle as unknown as Handle,
      index,
      column,
    }),
  );

  const emptyStatus = usePart(handle as never, "empty-status", {
    key: "empty-status",
    children: emptyLabel,
  });
  const emptyCell = usePart(handle as never, "empty-cell", {
    key: "empty-cell",
    children: emptyStatus,
  });
  const emptyRow = usePart(handle as never, "empty-row", {
    key: "empty",
    children: emptyCell,
  });

  // The rows are the primitive's visible run, not the host's roots.
  const rowIds = handle.api.visibleIds();
  const bodyRows =
    rowIds.length === 0
      ? [emptyRow]
      : rowIds.map((id, index) =>
        createElement(TreeGridRow, {
          key: id,
          handle: handle as unknown as Handle,
          index,
          id,
          columns: dataColumns,
        }),
      );

  const head = usePart(
    handle as never,
    "head",
    { children: createElement("tr", { role: "row" }, headerCells) },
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

TreeGrid.displayName = "tree-grid";

export { TreeGridRoot, TreeGridCaption, TreeGridHead, TreeGridBody } from "./tree-grid-parts";
export type { TreeGridRootProps } from "./tree-grid-parts";
