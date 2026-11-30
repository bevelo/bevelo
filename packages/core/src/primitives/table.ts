// The table, on the headless kernel: the host's rows in typed columns, with one
// roving row cursor. No DOM.
//
// The primitive owns exactly one piece of state — which row carries the tab
// stop — and everything else is read from the options on every part. Sorting is
// reported and never performed here, and selection is read from `selected` and
// reported through `onChange` (the older `onSelectionChange` is folded by the
// kernel), so no second copy of the host's state can drift from the first.
//
// The role follows the interaction, not the tag. A display-only table is
// `role="table"`, so a screen reader keeps its table navigation; as soon as rows
// become selection targets or activation targets the table is a widget, so it is
// `role="grid"` and rows carry `aria-selected`. Rendering a focusable row inside a
// plain table would describe a widget with the markup of a document.
//
// Sorting cycles asc -> desc -> none through `onSortChange`; `aria-sort` is
// written from the options, so it reflects what the host actually rendered
// rather than what the last press asked for.
//
// Keyboard, once a row has focus: Up/Down move by one enabled row, Home/End go to
// the ends, PageUp/PageDown move ten, Space toggles (multiple) or selects
// (single), Enter activates, and Ctrl/Cmd+A selects every enabled row. A move
// blocked at an end is still a key the table handles, so an arrow at the last row
// cannot scroll the page behind it. The header buttons sort on Enter/Space and
// ArrowDown steps into the body.
//
// What it does not own, because the kernel has no element (plan W1-11): moving
// DOM focus. The api's `focusRow` moves the cursor; the adapter focuses the row
// whose `data-row` is the primitive's `focused`, because only it holds the node.
// `tablePressBelongsToRow` is exported so both adapters ask the same question the
// primitive asks itself: a press on a control inside a cell belongs to that
// control, not to the row.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindTableRoot, focusTableRow, tablePressProbe } from "../bindings/collection-behavior";
import { createGridFocus } from "../engines/grid";
import { inputKeyStroke, preventInputDefault, stopInputPropagation } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { PrimitivePartContext, SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import type {
  TableAlign,
  TableCell,
  TableColumn,
  TableColumnKind,
  TableRow,
  TableSelectionMode,
  TableSort,
} from "./table-logic";

export type PrimitiveTableOptions = {
  /** The columns, in render order. Ids must be unique. */
  columns?: readonly TableColumn[];
  /** The rows, in render order. Ids must be unique. */
  rows?: readonly TableRow[];
  /** Id of the sorted column, or "" for none. The primitive never sorts. */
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
  /**
   * The accessible name of a row's selection control, used verbatim. Without it
   * the control is named after the row's first cell ("Select Ada Lovelace"), or
   * after its position ("Select row 3").
   */
  selectionLabel?: (row: TableRow, index: number) => string;
  /** Adapter-owned probe deciding whether a press input belongs to the row. */
  pressBelongsToRow?: (input: unknown) => boolean;
};

export type PrimitiveTableState = {
  /** The row the user moved to, if any. */
  focused: string | undefined;
};

export type PrimitiveTableApi = {
  /** Moves the cursor to a row, as a press on it would (the adapter focuses). */
  focusRow(id: string): void;
  /** The row carrying the roving tab stop right now, if any. */
  rovingId(): string | undefined;
  /** Toggles (multiple) or selects (single) one row, and reports it. */
  chooseRow(row: TableRow): void;
  /** Selects every enabled row, or clears them; only in multiple mode. */
  chooseAllRows(): void;
  /** Reports a row activation; disabled rows cannot be activated. */
  activateRow(row: TableRow): void;
  /** Cycles asc -> desc -> none for one column, reporting the next sort. */
  cycleSort(id: string): void;
};

const EMPTY_ROWS: readonly TableRow[] = [];
const EMPTY_COLUMNS: readonly TableColumn[] = [];
const EMPTY_IDS: readonly string[] = [];

/** The keys the row cursor owns. Left/Right stay the browser's in a table. */
const GRID_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** The kinds of column there are, and the alignment each defaults to. */
function kindOf(column: TableColumn): TableColumnKind {
  return column.kind ?? "text";
}

function alignOf(column: TableColumn): TableAlign {
  if (column.align !== undefined) return column.align;
  const kind = kindOf(column);
  return kind === "number" || kind === "actions" ? "end" : "start";
}

/** The inline width a header carries, or undefined when the column is elastic. */
function widthStyle(width: string | number | undefined): string | undefined {
  if (width === undefined) return undefined;
  if (typeof width === "string") {
    return width.trim() === "" ? undefined : "width: " + width;
  }
  if (!Number.isFinite(width) || width <= 0) return undefined;
  return "width: " + width + "px";
}

interface TableDerived {
  readonly rows: readonly TableRow[];
  readonly selected: readonly string[];
  readonly focused: string | undefined;
  readonly enabled: TableRow[];
  readonly rovingId: string | undefined;
}

let cache: TableDerived | undefined;

function tableGridFocus(rows: readonly TableRow[]) {
  return createGridFocus({
    rows: () => rows.length,
    columns: () => 1,
    isDisabled: (rowIndex) => rows[rowIndex]?.disabled === true,
  });
}

/**
 * The enabled rows and the tab stop for one (options, state) pair.
 *
 * A part is asked for once per row and once per cell, so filtering and scanning
 * inside the slot callbacks would be quadratic. One slot keyed on the inputs that
 * can change the answer keeps it linear; the cache validates every input, so
 * interleaved instances recompute rather than receive another instance's rows.
 */
function derive(options: PrimitiveTableOptions, state: PrimitiveTableState): TableDerived {
  const rows = options.rows ?? EMPTY_ROWS;
  const selected = options.selected ?? EMPTY_IDS;
  if (
    cache !== undefined &&
    cache.rows === rows &&
    cache.selected === selected &&
    cache.focused === state.focused
  ) {
    return cache;
  }
  const enabled = rows.filter((row) => row.disabled !== true);
  let rovingId: string | undefined;
  if (enabled.length > 0) {
    let preferred =
      state.focused === undefined
        ? -1
        : rows.findIndex((row) => row.disabled !== true && row.id === state.focused);
    if (preferred === -1) {
      preferred = rows.findIndex((row) => row.disabled !== true && selected.includes(row.id));
    }
    const grid = tableGridFocus(rows);
    const cell = preferred !== -1 ? grid.focus(preferred, 0) : grid.active();
    rovingId = cell === undefined ? undefined : rows[cell.row]?.id;
  }
  cache = { rows, selected, focused: state.focused, enabled, rovingId };
  return cache;
}

function columnAt(
  options: PrimitiveTableOptions,
  id: string | undefined,
): TableColumn | undefined {
  return (options.columns ?? EMPTY_COLUMNS).find((column) => column.id === id);
}

/**
 * A cell's content: the column's own seam first, then the row's cells by
 * position. Exported for the adapters, which render content and must call a host
 * `column.cell` callback exactly once per cell.
 */
export function tableCellValue(
  row: TableRow | undefined,
  column: TableColumn | undefined,
  columnIndex: number,
): TableCell | undefined {
  if (row === undefined) return undefined;
  if (column?.cell !== undefined) return column.cell(row);
  return row.cells[columnIndex];
}

function selectedCount(
  options: PrimitiveTableOptions,
  enabled: readonly TableRow[],
): { readonly all: boolean; readonly some: boolean } {
  const selected = options.selected ?? EMPTY_IDS;
  const chosen = enabled.filter((row) => selected.includes(row.id));
  const all = enabled.length > 0 && chosen.length === enabled.length;
  return { all, some: chosen.length > 0 && !all };
}

/**
 * The name a row's selection control announces. The host's callback names it
 * outright; otherwise the row's own first cell identifies it, because "select
 * this row" is only useful when the row says which one it is.
 */
function selectionName(
  options: PrimitiveTableOptions,
  row: TableRow,
  index: number,
): string {
  const custom = options.selectionLabel?.(row, index);
  if (custom !== undefined && custom.trim() !== "") return custom.trim();
  const first = (options.columns ?? EMPTY_COLUMNS)[0];
  const value =
    first === undefined ? undefined : first.cell !== undefined ? first.cell(row) : row.cells[0];
  const identity =
    typeof value === "string" && value.trim() !== "" ? value.trim() : `row ${index + 1}`;
  return `Select ${identity}`;
}

function selectAllState(
  options: PrimitiveTableOptions,
  enabled: readonly TableRow[],
): "checked" | "unchecked" | "indeterminate" {
  if ((options.selection ?? "none") !== "multiple") return "unchecked";
  const { all, some } = selectedCount(options, enabled);
  return some ? "indeterminate" : all ? "checked" : "unchecked";
}

function checkboxAttributes(
  state: "checked" | "unchecked" | "indeterminate",
  extras: Record<string, AttrValue>,
): Record<string, AttrValue> {
  return {
    role: "checkbox",
    "aria-checked": state === "indeterminate" ? "mixed" : state === "checked" ? "true" : "false",
    "data-state": state,
    "data-indeterminate": state === "indeterminate" ? "" : undefined,
    ...extras,
  };
}

function keyDown(
  ctx: PrimitivePartContext<PrimitiveTableOptions, PrimitiveTableState, PrimitiveTableApi>,
  event: unknown,
): void {
  const stroke = inputKeyStroke(event);
  if (stroke === undefined) return;

  const options = ctx.options;
  const derived = derive(options, ctx.state);
  const currentId = derived.rovingId;
  if (currentId === undefined) return;
  const key = stroke.key;

  // All six movement keys are delegated to the shared grid engine: the clamp,
  // page step, and disabled skip happen there, and `focusTableRow` moves DOM
  // focus afterwards when a browser root is bound. A move blocked at an end is
  // still a key the table handles.
  if (GRID_KEYS.has(key)) {
    const currentRowIndex = derived.rows.findIndex((row) => row.id === currentId);
    if (currentRowIndex === -1) return;
    const grid = tableGridFocus(derived.rows);
    grid.focus(currentRowIndex, 0);
    const moved = grid.move(key);
    preventInputDefault(event);
    const next = moved === undefined ? undefined : derived.rows[moved.row];
    if (next !== undefined && next.id !== currentId) {
      ctx.api.focusRow(next.id);
      focusTableRow(ctx.api, next.id);
    }
    return;
  }

  const current = derived.rows.find((row) => row.id === currentId);
  if (current === undefined) return;

  if (key === " " || key === "Spacebar") {
    if ((options.selection ?? "none") === "none") return;
    preventInputDefault(event);
    ctx.api.chooseRow(current);
    return;
  }

  if (key === "Enter") {
    preventInputDefault(event);
    ctx.api.activateRow(current);
    return;
  }

  if (
    (key === "a" || key === "A") &&
    (stroke.ctrlKey || stroke.metaKey) &&
    (options.selection ?? "none") === "multiple"
  ) {
    preventInputDefault(event);
    ctx.api.chooseAllRows();
  }
}


export const tablePrimitive = definePrimitive<
  PrimitiveTableOptions,
  PrimitiveTableState,
  PrimitiveTableApi
>({
  name: "table",
  defaults: {
    columns: EMPTY_COLUMNS,
    rows: EMPTY_ROWS,
    sortedBy: "",
    sortDirection: "asc",
    selection: "none",
    selected: EMPTY_IDS,
    emptyLabel: "No rows",
    label: "",
    caption: "",
    stickyHeader: true,
  },
  options: {
    columns: "list",
    rows: "list",
    sortedBy: "string",
    sortDirection: "string",
    selection: "string",
    selected: "list",
    emptyLabel: "string",
    label: "string",
    caption: "string",
    stickyHeader: "boolean",
    onSortChange: "callback",
    onChange: "callback",
    onSelectionChange: "callback",
    onActivate: "callback",
    selectionLabel: "callback",
    pressBelongsToRow: "callback",
  },
  aliasedAs: { onChange: ["onSelectionChange"] },
  state: () => ({ focused: undefined }),
  api: ({ get, set, options, emit }) => {
    /** Puts the ids in row order, keeping unknown ids in the order they arrived. */
    const inRowOrder = (ids: readonly string[]): string[] => {
      const wanted = new Set(ids);
      const ordered: string[] = [];
      for (const row of options().rows ?? EMPTY_ROWS) {
        if (wanted.delete(row.id)) ordered.push(row.id);
      }
      for (const id of wanted) ordered.push(id);
      return ordered;
    };

    const reportSelection = (ids: readonly string[]): void => {
      if ((options().selection ?? "none") === "none") return;
      emit("onChange", inRowOrder(ids));
    };

    return {
      focusRow(id) {
        if (get().focused === id) return;
        set({ focused: id });
      },
      rovingId() {
        return derive(options(), get()).rovingId;
      },
      chooseRow(row) {
        const selection = options().selection ?? "none";
        if (selection === "none" || row.disabled === true) return;
        const selected = options().selected ?? EMPTY_IDS;
        if (selection === "single") {
          if (selected.length === 1 && selected[0] === row.id) return;
          reportSelection([row.id]);
          return;
        }
        reportSelection(
          selected.includes(row.id)
            ? selected.filter((id) => id !== row.id)
            : [...selected, row.id],
        );
      },
      chooseAllRows() {
        const optionsNow = options();
        if ((optionsNow.selection ?? "none") !== "multiple") return;
        const enabled = (optionsNow.rows ?? EMPTY_ROWS).filter((row) => row.disabled !== true);
        if (enabled.length === 0) return;
        const selected = optionsNow.selected ?? EMPTY_IDS;
        const { all } = selectedCount(optionsNow, enabled);
        if (all) {
          const selectable = new Set(enabled.map((row) => row.id));
          reportSelection(selected.filter((id) => !selectable.has(id)));
          return;
        }
        reportSelection([...selected, ...enabled.map((row) => row.id)]);
      },
      activateRow(row) {
        if (row.disabled === true) return;
        emit("onActivate", row.id);
      },
      cycleSort(id) {
        const optionsNow = options();
        if (optionsNow.sortedBy !== id) {
          emit("onSortChange", { id, direction: "asc" });
          return;
        }
        if (optionsNow.sortDirection === "asc") {
          emit("onSortChange", { id, direction: "desc" });
          return;
        }
        emit("onSortChange", undefined);
      },
    };
  },
  slots: (_state, options): Record<
    string,
    SlotDefinition<PrimitiveTableOptions, PrimitiveTableState, PrimitiveTableApi>
  > => {
    const selection = options.selection ?? "none";
    const columns = options.columns ?? EMPTY_COLUMNS;
    const rows = options.rows ?? EMPTY_ROWS;
    const interactive = selection !== "none" || options.onActivate !== undefined;
    const columnCount = columns.length + (selection === "none" ? 0 : 1);

    return {
      root: {
        tag: "table",
        selects: (current, currentOptions) => [
          currentOptions.selection,
          (currentOptions.rows ?? EMPTY_ROWS).length,
          current.focused,
          currentOptions.label,
          currentOptions.caption,
        ],
        state: (current) => {
          const derived = derive(options, current);
          return {
            selection,
            label: options.label ?? "",
            caption: options.caption ?? "",
            empty: derived.rows.length === 0,
            focused: current.focused,
          };
        },
        attrs: (current): Record<string, AttrValue> => ({
          role: interactive ? "grid" : "table",
          "aria-label": (options.label ?? "") === "" ? undefined : options.label,
          "aria-multiselectable": selection === "multiple" ? "true" : undefined,
          "data-selection": selection,
          "data-empty": derive(options, current).rows.length === 0 ? "" : undefined,
        }),
        bind: bindTableRoot,
      },
      caption: {
        tag: "caption",
        when: () => (options.caption ?? "") !== "",
        state: () => ({ caption: options.caption ?? "" }),
        attrs: (): Record<string, AttrValue> => ({ "data-part": "caption" }),
      },
      head: {
        tag: "thead",
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "head",
          "data-sticky": options.stickyHeader !== false ? "" : undefined,
        }),
      },
      body: {
        tag: "tbody",
        attrs: (): Record<string, AttrValue> => ({ "data-part": "body" }),
      },
      "selection-header": {
        tag: "th",
        when: () => selection !== "none",
        attrs: (): Record<string, AttrValue> => ({ scope: "col", "data-selection": "" }),
      },
      "select-all": {
        tag: "span",
        role: "checkbox",
        when: () => selection !== "none",
        state: (current) => {
          const derived = derive(options, current);
          const state = selectAllState(options, derived.enabled);
          return { state, disabled: selectAllDisabled(options, derived.enabled) };
        },
        attrs: (current): Record<string, AttrValue> => {
          const enabled = derive(options, current).enabled;
          const state = selectAllState(options, enabled);
          const disabled = selectAllDisabled(options, enabled);
          return checkboxAttributes(state, {
            "aria-label": "Select all rows",
            "aria-disabled": disabled ? "true" : undefined,
            "data-selection-all": "",
            "data-disabled": disabled ? "" : undefined,
          });
        },
        on: (_current, _currentOptions, ctx) => ({
          click: (event) => {
            stopInputPropagation(event);
            ctx.api.chooseAllRows();
          },
        }),
      },
      column: {
        tag: "th",
        state: (_current, currentOptions, address) => {
          const column = columns[address.index ?? 0];
          const sorted = column !== undefined && column.sortable === true && currentOptions.sortedBy === column.id;
          return {
            id: column?.id ?? "",
            header: column?.header ?? "",
            kind: column === undefined ? "text" : kindOf(column),
            align: column === undefined ? "start" : alignOf(column),
            sortable: column?.sortable === true,
            sorted,
            direction: sorted ? currentOptions.sortDirection ?? "asc" : undefined,
            ariaSort: sortOf(column, currentOptions),
          };
        },
        attrs: (_current, currentOptions, address): Record<string, AttrValue> => {
          const column = columns[address.index ?? 0];
          if (column === undefined) return {};
          const sortable = column.sortable === true;
          const sorted = sortable && currentOptions.sortedBy === column.id;
          const sort = sorted ? (currentOptions.sortDirection === "desc" ? "descending" : "ascending") : "none";
          return {
            scope: "col",
            "data-column": column.id,
            "data-kind": kindOf(column),
            "data-align": alignOf(column),
            "data-sortable": sortable ? "" : undefined,
            "aria-sort": sortable ? sort : undefined,
            style: widthStyle(column.width),
          };
        },
      },
      "sort-button": {
        tag: "button",
        when: (_current, _currentOptions, address) => columns[address.index ?? 0]?.sortable === true,
        state: (_current, currentOptions, address) => {
          const column = columns[address.index ?? 0];
          const sorted = column !== undefined && currentOptions.sortedBy === column.id;
          return {
            id: column?.id ?? "",
            header: column?.header ?? "",
            sorted,
            direction: sorted ? currentOptions.sortDirection ?? "asc" : undefined,
          };
        },
        attrs: (_current, currentOptions, address): Record<string, AttrValue> => {
          const column = columns[address.index ?? 0];
          if (column === undefined) return {};
          const sorted = currentOptions.sortedBy === column.id;
          return {
            type: "button",
            "data-sort": column.id,
            "data-direction": sorted ? currentOptions.sortDirection ?? "asc" : undefined,
          };
        },
        on: (current, currentOptions, ctx, address) => {
          const column = columns[address.index ?? 0];
          if (column === undefined) return {};
          return {
            click: (event) => {
              stopInputPropagation(event);
              ctx.api.cycleSort(column.id);
            },
            keydown: (event) => {
              const key = inputKeyStroke(event)?.key;
              if (key === "Enter" || key === " " || key === "Spacebar") {
                // The press is handled here: a native button would also
                // synthesize a click of its own.
                preventInputDefault(event);
                ctx.api.cycleSort(column.id);
                return;
              }
              if (key === "ArrowDown") {
                preventInputDefault(event);
                const first = derive(currentOptions, current).enabled[0];
                if (first !== undefined) {
                  ctx.api.focusRow(first.id);
                  focusTableRow(ctx.api, first.id);
                }
              }
            },
          };
        },
      },
      row: {
        tag: "tr",
        selects: (current, currentOptions, address) => [
          derive(currentOptions, current).rovingId,
          currentOptions.selected,
          currentOptions.rows?.[address.index ?? 0],
        ],
        state: (current, currentOptions, address) => {
          const row = rows[address.index ?? 0];
          if (row === undefined) return {};
          const derived = derive(currentOptions, current);
          const selected = (currentOptions.selected ?? EMPTY_IDS).includes(row.id);
          return {
            id: row.id,
            index: address.index ?? 0,
            row,
            selected,
            disabled: row.disabled === true,
            tabStop: row.id === derived.rovingId,
          };
        },
        attrs: (current, currentOptions, address): Record<string, AttrValue> => {
          const row = rows[address.index ?? 0];
          if (row === undefined) return {};
          const derived = derive(currentOptions, current);
          const selected = (currentOptions.selected ?? EMPTY_IDS).includes(row.id);
          const disabled = row.disabled === true;
          return {
            "data-row": row.id,
            "aria-selected": selection === "none" ? undefined : selected ? "true" : "false",
            "data-selected": selected ? "" : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "data-disabled": disabled ? "" : undefined,
            tabindex: row.id === derived.rovingId ? 0 : -1,
          };
        },
        on: (_current, currentOptions, ctx, address) => {
          const row = rows[address.index ?? 0];
          if (row === undefined) return {};
          return {
            keydown: (event) => keyDown(ctx, event),
            focusin: () => ctx.api.focusRow(row.id),
            click: (event) => {
              if (!tablePressProbe(currentOptions, event)) return;
              ctx.api.focusRow(row.id);
              focusTableRow(ctx.api, row.id);
            },
            dblclick: (event) => {
              if (tablePressProbe(currentOptions, event)) ctx.api.activateRow(row);
            },
          };
        },
      },
      "selection-cell": {
        tag: "td",
        when: () => selection !== "none",
        attrs: (): Record<string, AttrValue> => ({ "data-selection": "" }),
      },
      "row-selection": {
        tag: "span",
        role: "checkbox",
        when: () => selection !== "none",
        state: (_current, currentOptions, address) => {
          const row = rows[address.index ?? 0];
          const index = address.index ?? 0;
          const selected = row !== undefined && (currentOptions.selected ?? EMPTY_IDS).includes(row.id);
          return {
            state: selected ? "checked" : "unchecked",
            disabled: row?.disabled === true,
            label: row === undefined ? "" : selectionName(currentOptions, row, index),
          };
        },
        attrs: (_current, currentOptions, address): Record<string, AttrValue> => {
          const row = rows[address.index ?? 0];
          if (row === undefined) return {};
          const index = address.index ?? 0;
          const selected = (currentOptions.selected ?? EMPTY_IDS).includes(row.id);
          const disabled = row.disabled === true;
          return checkboxAttributes(selected ? "checked" : "unchecked", {
            "aria-label": selectionName(currentOptions, row, index),
            "aria-disabled": disabled ? "true" : undefined,
            "data-row-selection": "",
            "data-disabled": disabled ? "" : undefined,
          });
        },
        on: (_current, _currentOptions, ctx, address) => {
          const row = rows[address.index ?? 0];
          if (row === undefined) return {};
          return {
            click: (event) => {
              stopInputPropagation(event);
              ctx.api.chooseRow(row);
            },
          };
        },
      },
      cell: {
        tag: "td",
        // The cell's *content* is the adapter's: `tableCellValue` is exported
        // for it to call once. Computing it here would run a host `column.cell`
        // callback again on every part read, and an adapter reads a part more
        // than once per render.
        state: (_current, currentOptions, address) => {
          const row = rows[address.index ?? 0];
          const column = columnAt(currentOptions, address.scope);
          return { rowId: row?.id, columnId: column?.id ?? "" };
        },
        attrs: (_current, currentOptions, address): Record<string, AttrValue> => {
          const column = columnAt(currentOptions, address.scope);
          if (column === undefined) return {};
          return {
            "data-column": column.id,
            "data-kind": kindOf(column),
            "data-align": alignOf(column),
          };
        },
      },
      "empty-row": {
        tag: "tr",
        when: () => rows.length === 0,
        attrs: (): Record<string, AttrValue> => ({ "data-empty": "" }),
      },
      "empty-cell": {
        tag: "td",
        role: "status",
        when: () => rows.length === 0,
        state: () => ({ label: options.emptyLabel ?? "No rows" }),
        attrs: (): Record<string, AttrValue> => ({
          colspan: Math.max(columnCount, 1),
          role: "status",
          "data-empty": "",
        }),
      },
    };
  },
});

/** Whether the select-all control is inert: no enabled row, or not multiple mode. */
function selectAllDisabled(
  options: PrimitiveTableOptions,
  enabled: readonly TableRow[],
): boolean {
  return enabled.length === 0 || (options.selection ?? "none") !== "multiple";
}

/** The aria-sort value of a column, or undefined when it does not sort. */
function sortOf(
  column: TableColumn | undefined,
  options: PrimitiveTableOptions,
): "ascending" | "descending" | "none" | undefined {
  if (column === undefined || column.sortable !== true) return undefined;
  if (options.sortedBy !== column.id) return "none";
  return options.sortDirection === "desc" ? "descending" : "ascending";
}
