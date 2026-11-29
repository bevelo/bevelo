// The Solid adapter for the tree-grid primitive.
//
// The primitive owns the flattened rows (the same `flattenTree` the tree
// renders), the expansion and selection sets with their controlled and
// uncontrolled halves, the roving cursor, the keyboard and every attribute; Solid
// owns every element. This is the same split React's
// ../react/src/tree-grid.tsx documents in full, with Solid's idioms: the rows are
// memoised on the host's data so a state change updates their attributes in place
// instead of rebuilding the nodes.
//
// Markup is the view-based component's: `table[role=treegrid]`, the caption and
// header band, one `tr[role=row]` per visible row with aria-level and
// aria-expanded, the first column's `td[role=gridcell]` holding the indent span,
// the twisty `button[data-toggle]` (or its alignment placeholder) and the label,
// then one `td[role=gridcell]` per remaining column. An empty grid renders the
// `role=status` cell instead.
//
// What stays here is the DOM the kernel cannot have (plan W1-11): after a key the
// wrapper focuses the row whose `data-id` is the new cursor, and a row press
// focuses its own element once the primitive has decided the press was the row's.
//
// @stable — follows semver.

import { For, Show, createMemo, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, TreeGridColumn, TreeItem } from "@ui-kit/core";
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
import { childNodes } from "./description";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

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
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<TreeGridPartState>;
  /** The table element. */
  ref?: unknown;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const OWNED = [
  "columns",
  "items",
  "expanded",
  "defaultExpanded",
  "selection",
  "selected",
  "label",
  "caption",
  "stickyHeader",
  "emptyLabel",
  "indent",
  "onExpandedChange",
  "onChange",
  "onSelectionChange",
  "render",
  "ref",
] as const;

// One identity per empty list: a fresh `[]` on every read would look like a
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
}): JSX.Element {
  // One call per cell per render: the primitive's part carries attributes, not
  // content, so a host `column.cell` callback is never run twice.
  const value: readonly Child[] | string | undefined = treeGridCellValue(props.column, props.item);
  const content =
    value === undefined
      ? undefined
      : typeof value === "string"
        ? value
        : (childNodes(value) as JSX.Element);
  return usePart(
    props.handle as never,
    "cell",
    () => ({ children: content as JSX.Element }),
    undefined,
    { index: props.rowIndex, scope: props.column.id },
  );
}

/** One body row: the tree column with its twisty and label, then the cells. */
function TreeGridRow(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly id: string;
  readonly columns: readonly TreeGridColumn[];
}): JSX.Element {
  const address = { index: props.index };
  const toggle = usePart(props.handle as never, "toggle", {}, undefined, address);
  const placeholder = usePart(props.handle as never, "toggle-placeholder", {}, undefined, address);
  const indent = usePart<{ label: string }>(
    props.handle as never,
    "indent",
    () => ({
      children: (partState: { readonly label: string }) => (
        <>
          {toggle}
          {placeholder}
          {partState.label}
        </>
      ),
    }),
    undefined,
    address,
  );
  const treeCell = usePart(
    props.handle as never,
    "tree-cell",
    () => ({ children: indent }),
    undefined,
    address,
  );
  // The row's item comes from the primitive's row state, so the host's tree is
  // not walked a second time.
  const rowState = props.handle.part("row", address)?.state as
    | { readonly item?: TreeItem }
    | undefined;
  const item = rowState?.item;
  return usePart(
    props.handle as never,
    "row",
    () => ({
      children: (
        <>
          {treeCell}
          <For each={props.columns}>
            {(column) => (
              <TreeGridDataCell
                handle={props.handle}
                rowIndex={props.index}
                item={item}
                column={column}
              />
            )}
          </For>
        </>
      ),
      // Runs after the primitive's own click: it has moved the cursor when the
      // press belonged to an enabled row, and this focuses the row element.
      onClick: (event: MouseEvent) => {
        if (!treeGridPressBelongsToRow(event)) return;
        if (props.handle.instance.get().focused !== props.id) return;
        (event.currentTarget as HTMLElement | null)?.focus();
      },
    }),
    undefined,
    address,
  );
}

/** One header cell. */
function TreeGridHeaderCell(props: {
  readonly handle: Handle;
  readonly index: number;
  readonly column: TreeGridColumn;
}): JSX.Element {
  return usePart(
    props.handle as never,
    "column",
    () => ({ children: props.column.header }),
    undefined,
    { index: props.index },
  );
}

export function TreeGrid(props: TreeGridProps): JSX.Element {
  const [local, element] = splitProps(props, OWNED);

  const options = () => ({
    columns: local.columns ?? EMPTY_COLUMNS,
    items: local.items ?? EMPTY_ITEMS,
    ...(local.expanded === undefined ? {} : { expanded: local.expanded }),
    defaultExpanded: local.defaultExpanded ?? EMPTY_IDS,
    selection: local.selection ?? "none",
    ...(local.selected === undefined ? {} : { selected: local.selected }),
    label: local.label ?? "",
    caption: local.caption ?? "",
    stickyHeader: local.stickyHeader !== false,
    emptyLabel: local.emptyLabel ?? "No rows",
    indent: local.indent ?? 16,
    pressBelongsToRow: treeGridPressBelongsToRow,
    ...(local.onExpandedChange === undefined
      ? {}
      : { onExpandedChange: local.onExpandedChange }),
    ...(local.onChange === undefined ? {} : { onChange: local.onChange }),
    ...(local.onSelectionChange === undefined
      ? {}
      : { onSelectionChange: local.onSelectionChange }),
  });

  const handle = usePrimitive(treeGridPrimitive, options);

  const columns = createMemo(() => treeGridColumns({ columns: local.columns ?? EMPTY_COLUMNS }));
  const dataColumns = createMemo(() => columns().slice(1));

  let root: HTMLTableElement | undefined;

  // The primitive moved the cursor; focus its row. Found by data attribute
  // because Solid has not necessarily re-rendered the rows' tabindex yet.
  const focusMovingRow = (event: KeyboardEvent): void => {
    if (!event.defaultPrevented) return;
    const id = handle.instance.get().focused;
    if (id === undefined || root === undefined) return;
    for (const candidate of root.querySelectorAll<HTMLElement>("[data-id]")) {
      if (candidate.getAttribute("data-id") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const headerCells = createMemo(() =>
    columns().map((column, index) => (
      <TreeGridHeaderCell
        handle={handle as unknown as Handle}
        index={index}
        column={column}
      />
    )),
  );

  // The visible rows are the primitive's, not the host's roots. `visibleIds`
  // reads no signal itself, so the revision is read first; the row list is then
  // rebuilt only when the ids (or the host's data or columns) change, so a focus
  // move updates attributes in place.
  const rowIds = createMemo(() => {
    handle.revision();
    return handle.api.visibleIds();
  });

  const bodyRows = (): JSX.Element => (
    <For each={rowIds()}>
      {(id, index) => (
        <TreeGridRow
          handle={handle as unknown as Handle}
          index={index()}
          id={id}
          columns={dataColumns()}
        />
      )}
    </For>
  );

  // Both empty parts are read unconditionally — `when` decides whether they
  // render — so the part set does not depend on the row count.
  const emptyStatus = usePart(handle as never, "empty-status", () => ({
    children: local.emptyLabel ?? "No rows",
  }));
  const emptyCell = usePart(handle as never, "empty-cell", () => ({ children: emptyStatus }));
  const emptyRow = usePart(handle as never, "empty-row", () => ({ children: emptyCell }));

  // Built once at setup: a part's host accessor is read more than once per
  // render, and each read that builds JSX moves the nodes already placed in
  // another row. Reactive reads stay inside the JSX expressions, where Solid
  // tracks them.
  const headerRow = <tr role="row">{headerCells()}</tr>;
  const bodyContent = (
    <Show when={rowIds().length > 0} fallback={emptyRow}>
      {bodyRows()}
    </Show>
  );
  const head = usePart(handle as never, "head", { children: headerRow });
  const body = usePart(handle as never, "body", { children: bodyContent });
  const captionPart = usePart(handle as never, "caption", () => ({
    children: local.caption ?? "",
  }));

  return usePart<TreeGridPartState>(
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
        children: (
          <>
            {captionPart}
            {head}
            {body}
          </>
        ),
      };
    },
    local.render,
  );
}

export { TreeGridRoot, TreeGridCaption, TreeGridHead, TreeGridBody } from "./tree-grid-parts";
export type { TreeGridRootProps } from "./tree-grid-parts";
