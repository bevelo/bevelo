// A tree-grid on the headless kernel: a tree flattened into rows, with a column
// grid laid over them. No DOM.
//
// The rows are the same flattened run `../components/tree`'s `flattenTree`
// produces — tree-grid imports it (through ./tree's re-export of the same
// function) instead of walking the data again, so the tree and the tree-grid can
// never disagree about which nodes are visible, what depth a row is at or what
// "disabled" means (it inherits down a subtree). This is why the two primitives
// ship together.
//
// Three decisions carried over from the view-based component:
//
// - The first column is never data. It always renders the expand/collapse
//   twisty and the node's label, which is what makes the row a tree row; a
//   column[0].cell would have nowhere to put the twisty, so it is ignored. The
//   remaining columns take cell(item) and render nothing when it is absent.
// - Sorting is not here. The table has sortedBy/sortDirection/onSortChange; the
//   tree-grid's spec gives it none of those, so a sortable header would be a
//   button that reports nothing. Headers stay static th[scope=col].
// - Expansion and selection are the host's when it passes expanded/selected, and
//   internal otherwise, exactly like the tree. The kernel's controlled latch
//   keeps a local write out of a controlled field; the request is still
//   reported.
//
// The parts are the view-based markup: `root` (table[role=treegrid]), `caption`,
// `head`, `column`/`row`/`cell` (addressed by index, a cell also by its column
// id), the first column's `tree-cell`/`indent`/`toggle`/`toggle-placeholder`,
// and the `empty-row`/`empty-cell`/`empty-status` shape an empty grid renders.
//
// What it does not own: moving DOM focus. The api's `focus(id)` moves the cursor;
// the adapter focuses the row whose `data-id` is the primitive's `focused`.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindTreeGridRoot,
  focusTreeGridRow,
  treeGridPressProbe,
} from "../bindings/collection-behavior";
import { createGridFocus } from "../engines/grid";
import { inputKeyStroke, preventInputDefault, stopInputPropagation } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitivePartContext, SlotDefinition } from "../primitive";
import type { AttrValue, Child } from "../description";
import { flattenTree } from "./tree-logic";
import type { TreeItem, TreeRow } from "./tree-logic";
import type { TreeGridColumn } from "./tree-grid-logic";
import { initialTreeExpanded } from "./tree";

export type PrimitiveTreeGridSelection = "none" | "single" | "multiple";

export type PrimitiveTreeGridOptions = {
  /** The column grid over the tree. The first column renders the tree itself. */
  columns?: readonly TreeGridColumn[];
  /** The tree data. The primitive renders the visible part of it. */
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
  /** Releases the host's sticky header styles; the primitive only reports it. */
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
  /** Adapter-owned probe deciding whether a press input belongs to the row. */
  pressBelongsToRow?: (input: unknown) => boolean;
};

export type PrimitiveTreeGridState = {
  /** The host's ids when it controls expansion, else the grid's own. */
  expanded: readonly string[];
  /** The host's ids when it controls selection, else the grid's own. */
  selected: readonly string[];
  /** The row the user last moved to, if any. */
  focused: string | undefined;
};

export type PrimitiveTreeGridApi = {
  /** The ids the grid is expanded on as it renders them. */
  expandedIds(): string[];
  /** The ids of the rows visible right now. */
  visibleIds(): string[];
  /** The ids the grid is selected on as it renders them. */
  selectedIds(): string[];
  /** Expands or collapses a row, exactly as its twisty would. */
  toggle(id: string): void;
  /** Moves the cursor to a row, as a click on it would (the adapter focuses). */
  focus(id: string): void;
  /**
   * Applies one selection gesture to a row: toggle in multiple mode, set or
   * clear in single mode, nothing in `none`. Shared by a row press and Space.
   */
  toggleSelection(id: string): void;
  /** The row carrying the roving tab stop right now, if any. */
  rovingId(): string | undefined;
};

const EMPTY_ITEMS: readonly TreeItem[] = [];
const EMPTY_COLUMNS: readonly TreeGridColumn[] = [];
const FALLBACK_COLUMN: TreeGridColumn = { id: "label", header: "" };
const DEFAULT_INDENT = 16;

/** The keys the row cursor owns. Left/Right are the tree's, not a grid movement. */
const GRID_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function indentOf(options: PrimitiveTreeGridOptions): number {
  return Math.max(0, finite(options.indent ?? DEFAULT_INDENT));
}

/** The width a header carries, or undefined when the column is elastic. */
function widthStyle(width: number | string | undefined): string | undefined {
  if (width === undefined) return undefined;
  return typeof width === "number" ? "width: " + Math.max(0, width) + "px" : "width: " + width;
}

/**
 * The columns the grid renders: the host's, or one unnamed fallback column so an
 * empty `columns` still has a first column for the tree control.
 *
 * Exported because the adapter renders the header row and the data cells from
 * the same list; one function means a host-columns/fallback disagreement cannot
 * produce a cell for a column the grid never described.
 */
export function treeGridColumns(options: PrimitiveTreeGridOptions): readonly TreeGridColumn[] {
  const columns = options.columns ?? EMPTY_COLUMNS;
  return columns.length === 0 ? [FALLBACK_COLUMN] : columns;
}

/**
 * The row carrying the roving tab stop.
 *
 * The row the user moved to while it is visible and enabled, else the host's
 * first selected row, else the first usable row. Rows removed by a collapse
 * therefore never keep the tab stop.
 */
function treeGridFocus(rows: readonly TreeRow[]) {
  return createGridFocus({
    rows: () => rows.length,
    columns: () => 1,
    isDisabled: (rowIndex) => rows[rowIndex]?.disabled === true,
  });
}

function rovingIdOf(
  rows: readonly TreeRow[],
  selected: readonly string[],
  focused: string | undefined,
): string | undefined {
  let preferred =
    focused === undefined
      ? -1
      : rows.findIndex((row) => !row.disabled && row.item.id === focused);
  if (preferred === -1) {
    preferred = rows.findIndex((row) => !row.disabled && selected.includes(row.item.id));
  }
  const grid = treeGridFocus(rows);
  const cell = preferred !== -1 ? grid.focus(preferred, 0) : grid.active();
  return cell === undefined ? undefined : rows[cell.row]?.item.id;
}

interface TreeGridDerived {
  readonly items: readonly TreeItem[];
  readonly expanded: readonly string[];
  readonly selected: readonly string[];
  readonly focused: string | undefined;
  readonly rows: TreeRow[];
  readonly rovingId: string | undefined;
}

let cache: TreeGridDerived | undefined;

/**
 * The rows and the tab stop for one (options, state) pair.
 *
 * A part is asked for once per row and once per cell, so flattening inside the
 * slot callbacks would be quadratic. One slot keyed on the inputs that can
 * change the answer keeps it linear; the cache validates every input, so
 * interleaved instances recompute rather than receive another instance's rows.
 */
function derive(options: PrimitiveTreeGridOptions, state: PrimitiveTreeGridState): TreeGridDerived {
  const items = options.items ?? EMPTY_ITEMS;
  if (
    cache !== undefined &&
    cache.items === items &&
    cache.expanded === state.expanded &&
    cache.selected === state.selected &&
    cache.focused === state.focused
  ) {
    return cache;
  }
  const rows = flattenTree(items, new Set(state.expanded), false);
  cache = {
    items,
    expanded: state.expanded,
    selected: state.selected,
    focused: state.focused,
    rows,
    rovingId: rovingIdOf(rows, state.selected, state.focused),
  };
  return cache;
}

function rowAt(
  state: PrimitiveTreeGridState,
  options: PrimitiveTreeGridOptions,
  address: { readonly index?: number },
): TreeRow | undefined {
  return derive(options, state).rows[address.index ?? 0];
}

function columnAt(options: PrimitiveTreeGridOptions, id: string | undefined): TreeGridColumn | undefined {
  return treeGridColumns(options).find((column) => column.id === id);
}

/** A cell's content for one row, from the column's own seam. */
export function treeGridCellValue(
  column: TreeGridColumn | undefined,
  item: TreeItem | undefined,
): readonly Child[] | string | undefined {
  if (column === undefined || item === undefined) return undefined;
  return column.cell?.(item);
}

function rowAttributes(
  row: TreeRow,
  rovingId: string | undefined,
  selected: readonly string[],
  options: PrimitiveTreeGridOptions,
): Record<string, AttrValue> {
  const selectable = (options.selection ?? "none") !== "none";
  const chosen = selectable && selected.includes(row.item.id);
  return {
    role: "row",
    "aria-level": row.level,
    // Only a row that owns a subtree claims an expansion state; aria-expanded on
    // a leaf would promise children it has not.
    "aria-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
    // With selection="none" no row is selectable, so "not selected" is not
    // information a screen reader can act on.
    "aria-selected": selectable ? (chosen ? "true" : "false") : undefined,
    "aria-disabled": row.disabled ? "true" : undefined,
    tabindex: row.item.id === rovingId ? 0 : -1,
    "data-id": row.item.id,
    "data-level": row.level,
    "data-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
    "data-selected": chosen ? "" : undefined,
    "data-disabled": row.disabled ? "" : undefined,
  };
}

function toggleRow(
  ctx: PrimitivePartContext<PrimitiveTreeGridOptions, PrimitiveTreeGridState, PrimitiveTreeGridApi>,
  row: TreeRow,
): void {
  if (row.disabled || !row.hasChildren) return;
  ctx.api.toggle(row.item.id);
}

function keyDown(
  ctx: PrimitivePartContext<PrimitiveTreeGridOptions, PrimitiveTreeGridState, PrimitiveTreeGridApi>,
  event: unknown,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined) return;
  const derived = derive(ctx.options, ctx.state);
  const all = derived.rows;
  const currentId = derived.rovingId;
  if (currentId === undefined) return;
  const currentIndex = all.findIndex((row) => row.item.id === currentId);
  if (currentIndex === -1) return;
  const current = all[currentIndex]!;
  const key = stroke.key;

  // The grid engine owns the vertical cursor, the page step and the disabled
  // skip. A move blocked at an end is still a key the grid handles, so an arrow
  // at the last row cannot scroll the page behind it.
  if (GRID_KEYS.has(key)) {
    const grid = treeGridFocus(all);
    grid.focus(currentIndex, 0);
    const moved = grid.move(key);
    preventInputDefault(event);
    const next = moved === undefined ? undefined : all[moved.row];
    if (next !== undefined && next.item.id !== currentId) {
      ctx.api.focus(next.item.id);
      focusTreeGridRow(ctx.api, next.item.id);
    }
    return;
  }

  let handled = true;

  if (key === "ArrowRight") {
    // APG tree grid: a closed parent opens; an open parent moves into its first
    // child. Nothing happens on a leaf, which has nowhere to go.
    if (current.hasChildren && !current.expanded) {
      ctx.api.toggle(current.item.id);
    } else if (current.hasChildren) {
      const from = all.indexOf(current);
      const firstChild = all
        .slice(from + 1)
        .find((row) => row.level === current.level + 1 && !row.disabled);
      if (firstChild !== undefined) {
        ctx.api.focus(firstChild.item.id);
        focusTreeGridRow(ctx.api, firstChild.item.id);
      }
    }
  } else if (key === "ArrowLeft") {
    if (current.hasChildren && current.expanded) {
      ctx.api.toggle(current.item.id);
    } else if (current.parentId !== undefined) {
      const parent = all.find((row) => row.item.id === current.parentId);
      if (parent !== undefined && !parent.disabled) {
        ctx.api.focus(parent.item.id);
        focusTreeGridRow(ctx.api, parent.item.id);
      }
    }
  } else if (key === "Enter") {
    // A parent row's activation is opening it; a leaf's activation is choosing
    // it.
    if (current.hasChildren) {
      ctx.api.toggle(current.item.id);
    } else {
      ctx.api.toggleSelection(current.item.id);
    }
  } else if (key === " " || key === "Spacebar") {
    ctx.api.toggleSelection(current.item.id);
  } else {
    handled = false;
  }

  if (handled) preventInputDefault(event);
}


export const treeGridPrimitive = definePrimitive<
  PrimitiveTreeGridOptions,
  PrimitiveTreeGridState,
  PrimitiveTreeGridApi
>({
  name: "tree-grid",
  defaults: {
    columns: EMPTY_COLUMNS,
    items: EMPTY_ITEMS,
    defaultExpanded: [],
    selection: "none",
    label: "",
    caption: "",
    stickyHeader: true,
    emptyLabel: "No rows",
    indent: DEFAULT_INDENT,
  },
  options: {
    columns: "list",
    items: "list",
    expanded: "list",
    defaultExpanded: "list",
    selection: "string",
    selected: "list",
    label: "string",
    caption: "string",
    stickyHeader: "boolean",
    emptyLabel: "string",
    indent: "number",
    onExpandedChange: "callback",
    onChange: "callback",
    onSelectionChange: "callback",
    pressBelongsToRow: "callback",
  },
  controlled: ["expanded", "selected"],
  aliasedAs: { onChange: ["onSelectionChange"] },
  state: (options) => ({
    expanded:
      options.expanded ??
      initialTreeExpanded(options.items ?? EMPTY_ITEMS, options.defaultExpanded ?? []),
    selected: options.selected ?? [],
    focused: undefined,
  }),
  api: ({ get, set, options, emit }) => {
    const visibleRows = (): TreeRow[] => derive(options(), get()).rows;

    const setExpanded = (id: string, expand: boolean): void => {
      const current = get().expanded;
      const next = expand
        ? current.includes(id)
          ? [...current]
          : [...current, id]
        : current.filter((entry) => entry !== id);
      if (next.length === current.length && next.every((entry) => current.includes(entry))) {
        return;
      }
      // Report-only while the host controls the field, exactly as the
      // view-based component does.
      if (options().expanded === undefined) {
        set({ expanded: next });
      }
      emit("onExpandedChange", [...next]);
    };

    const setSelected = (ids: readonly string[]): void => {
      const current = get().selected;
      const unchanged = ids.length === current.length && ids.every((id) => current.includes(id));
      if (unchanged) return;
      if (options().selected === undefined) {
        set({ selected: [...ids] });
      }
      emit("onChange", [...ids]);
    };

    const toggleSelected = (id: string): void => {
      const row = visibleRows().find((entry) => entry.item.id === id);
      if (row === undefined || row.disabled) return;
      const mode = options().selection ?? "none";
      if (mode === "none") return;
      const current = get().selected;
      if (mode === "single") {
        setSelected(current.includes(id) ? [] : [id]);
        return;
      }
      setSelected(
        current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
      );
    };

    return {
      expandedIds() {
        return [...get().expanded];
      },
      visibleIds() {
        return visibleRows().map((row) => row.item.id);
      },
      selectedIds() {
        return [...get().selected];
      },
      toggle(id) {
        const row = visibleRows().find((entry) => entry.item.id === id);
        if (row === undefined || !row.hasChildren || row.disabled) return;
        setExpanded(id, !row.expanded);
      },
      focus(id) {
        if (get().focused === id) return;
        set({ focused: id });
      },
      rovingId() {
        return derive(options(), get()).rovingId;
      },
      // Internal to the keyboard and the row press, but part of the api so both
      // paths share one selection rule.
      toggleSelection(id: string) {
        toggleSelected(id);
      },
    };
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveTreeGridOptions, PrimitiveTreeGridState, PrimitiveTreeGridApi>
  > => {
    const columns = treeGridColumns(options);
    const first = columns[0] ?? FALLBACK_COLUMN;
    return {
      root: {
        tag: "table",
        role: "treegrid",
        selects: (current, currentOptions) => [
          currentOptions.selection,
          currentOptions.label,
          currentOptions.caption,
          currentOptions.stickyHeader,
          current.expanded,
          current.selected,
        ],
        state: (current) => ({
          selection: options.selection ?? "none",
          label: options.label ?? "",
          caption: options.caption ?? "",
          expanded: [...current.expanded],
          selected: [...current.selected],
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "treegrid",
          "aria-label": (options.label ?? "") === "" ? undefined : options.label,
          "aria-multiselectable": options.selection === "multiple" ? "true" : undefined,
          "data-selection": options.selection ?? "none",
          "data-sticky-header": options.stickyHeader !== false ? "" : undefined,
        }),
        bind: bindTreeGridRoot,
      },
      caption: {
        tag: "caption",
        when: () => (options.caption ?? "") !== "",
        state: () => ({ caption: options.caption ?? "" }),
        attrs: (): Record<string, AttrValue> => ({ "data-part": "caption" }),
      },
      head: {
        tag: "thead",
        attrs: (): Record<string, AttrValue> => ({ "data-part": "head" }),
      },
      body: {
        tag: "tbody",
        attrs: (): Record<string, AttrValue> => ({ "data-part": "body" }),
      },
      column: {
        tag: "th",
        role: "columnheader",
        state: (_current, currentOptions, address) => {
          const column = treeGridColumns(currentOptions)[address.index ?? 0];
          return {
            id: column?.id ?? "",
            header: column?.header ?? "",
            kind: column?.kind ?? "text",
            align: column?.align,
            width: column?.width,
          };
        },
        attrs: (_current, currentOptions, address): Record<string, AttrValue> => {
          const column = treeGridColumns(currentOptions)[address.index ?? 0];
          if (column === undefined) return {};
          return {
            role: "columnheader",
            scope: "col",
            "data-column": column.id,
            "data-kind": column.kind ?? "text",
            "data-align": column.align,
            style: widthStyle(column.width),
          };
        },
      },
      row: {
        tag: "tr",
        role: "row",
        selects: (current, currentOptions, address) => [
          rowAt(current, currentOptions, address)?.item.id,
          rowAt(current, currentOptions, address)?.expanded,
          derive(currentOptions, current).rovingId,
          current.selected,
        ],
        state: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          const rovingId = derive(currentOptions, current).rovingId;
          return {
            id: row.item.id,
            item: row.item,
            level: row.level,
            hasChildren: row.hasChildren,
            expanded: row.expanded,
            disabled: row.disabled,
            selected: current.selected.includes(row.item.id),
            tabStop: row.item.id === rovingId,
          };
        },
        attrs: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          return rowAttributes(
            row,
            derive(currentOptions, current).rovingId,
            current.selected,
            currentOptions,
          );
        },
        on: (current, currentOptions, ctx, address) => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          return {
            keydown: (event) => keyDown(ctx, event),
            focusin: () => ctx.api.focus(row.item.id),
            click: (event) => {
              if (!treeGridPressProbe(currentOptions, event)) return;
              if (row.disabled) return;
              ctx.api.focus(row.item.id);
              focusTreeGridRow(ctx.api, row.item.id);
              ctx.api.toggleSelection(row.item.id);
            },
          };
        },
      },
      "tree-cell": {
        tag: "td",
        role: "gridcell",
        attrs: (): Record<string, AttrValue> => ({ role: "gridcell", "data-column": first.id }),
      },
      indent: {
        tag: "span",
        state: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          return {
            level: row?.level ?? 1,
            label: row?.item.label ?? "",
            hasChildren: row?.hasChildren === true,
            expanded: row?.expanded === true,
            disabled: row?.disabled === true,
          };
        },
        attrs: (current, currentOptions, address): Record<string, AttrValue> => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          return {
            style: "padding-left: " + (row.level - 1) * indentOf(currentOptions) + "px",
          };
        },
      },
      toggle: {
        tag: "button",
        when: (current, currentOptions, address) => rowAt(current, currentOptions, address)?.hasChildren === true,
        state: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          return { expanded: row?.expanded === true, disabled: row?.disabled === true };
        },
        attrs: (current, currentOptions, address): Record<string, AttrValue> => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          return {
            type: "button",
            "aria-label": row.expanded ? "Collapse" : "Expand",
            "aria-expanded": row.expanded ? "true" : "false",
            // The row is the tab stop; a tabbable button per row would multiply
            // the tab stops the roving pattern exists to avoid.
            tabindex: -1,
            "data-toggle": "",
          };
        },
        on: (current, currentOptions, ctx, address) => {
          const row = rowAt(current, currentOptions, address);
          if (row === undefined) return {};
          return {
            click: (event) => {
              // The twisty never selects the row it sits in.
              stopInputPropagation(event);
              if (row.disabled) return;
              toggleRow(ctx, row);
            },
          };
        },
      },
      "toggle-placeholder": {
        tag: "span",
        when: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          return row !== undefined && !row.hasChildren;
        },
        attrs: (): Record<string, AttrValue> => ({
          "aria-hidden": "true",
          "data-toggle-placeholder": "",
          // Keeps a leaf's label aligned with its siblings' instead of shifting
          // it left.
          style: "display: inline-block; width: 16px",
        }),
      },
      cell: {
        tag: "td",
        role: "gridcell",
        // The cell's *content* is the adapter's: `treeGridCellValue` is exported
        // for it to call once. Computing it here would run a host `column.cell`
        // callback again on every part read, and an adapter reads a part more
        // than once per render.
        state: (current, currentOptions, address) => {
          const row = rowAt(current, currentOptions, address);
          const column = columnAt(currentOptions, address.scope);
          return { rowId: row?.item.id, columnId: column?.id ?? "" };
        },
        attrs: (current, currentOptions, address): Record<string, AttrValue> => {
          const row = rowAt(current, currentOptions, address);
          const column = columnAt(currentOptions, address.scope);
          if (row === undefined || column === undefined) return {};
          return { role: "gridcell", "data-column": column.id };
        },
      },
      "empty-row": {
        tag: "tr",
        role: "row",
        when: (current, currentOptions) => derive(currentOptions, current).rows.length === 0,
        attrs: (): Record<string, AttrValue> => ({ role: "row" }),
      },
      "empty-cell": {
        tag: "td",
        role: "gridcell",
        when: (current, currentOptions) => derive(currentOptions, current).rows.length === 0,
        attrs: (): Record<string, AttrValue> => ({
          role: "gridcell",
          colspan: treeGridColumns(options).length,
        }),
      },
      "empty-status": {
        tag: "span",
        role: "status",
        when: (current, currentOptions) => derive(currentOptions, current).rows.length === 0,
        state: () => ({ label: options.emptyLabel ?? "No rows" }),
        attrs: (): Record<string, AttrValue> => ({ role: "status", "data-empty": "" }),
      },
    };
  },
});
