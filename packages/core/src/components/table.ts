// A table: the host's rows in typed columns, with one roving row cursor.
//
// The component owns exactly one thing — which row carries the tab stop — and
// everything else is the host's: sorting is reported and never performed here,
// and selection is read from `selected` and reported through
// `onChange`, so no second copy of the host's state can drift from
// the first. That is the same division as the calendar's month and the tree's
// selection, and it is what lets a host sort or filter on a server round trip
// without the table claiming a sort it did not receive.
//
// The role follows the interaction, not the tag. A display-only table is
// `role="table"`, so a screen reader keeps its table navigation; as soon as rows
// become selection targets or activation targets the table is a widget, so it
// is `role="grid"` and rows carry `aria-selected`. Rendering a focusable row
// inside a plain table would describe a widget with the markup of a document.
//
// Sorting cycles asc -> desc -> none through `onSortChange`; `aria-sort` is
// written from the props, so it reflects what the host actually rendered rather
// than what the last press asked for. A cell is a string or a Child[], which is
// how a host puts a button in an actions column without the table growing a
// second renderer. Cells, headers and rows are keyed by id, so a re-render
// keeps the nodes that did not change and a moved column does not lose focus.
//
// The leading selection column hosts a select-all checkbox derived from the
// enabled rows: checked, mixed or unchecked. It only acts in multiple mode — a
// "select all" that produced four ids for a single-selection host would break
// the host's own invariant — so in single mode it renders unavailable instead.
//
// Keyboard, once a row has focus: Up/Down move by one enabled row, Home/End go
// to the ends, PageUp/PageDown move ten, Space toggles (multiple) or selects
// (single), Enter activates, and Ctrl/Cmd+A selects every enabled row — the
// select-all checkbox is pointer-only otherwise, and a keyboard user should not
// have to visit thirty checkboxes. Disabled rows are skipped by movement and
// cannot be selected or activated. The header buttons sort on Enter/Space and
// ArrowDown steps into the body, which is the APG grid's answer to "how do I get
// from the column header into the data".
//
// An empty table still renders the header band and a `role="status"` cell, so a
// screen reader hears "No rows" instead of an unexplained absence of content.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { createGridFocus } from "../engines/grid";
import type { Child, Description } from "../render";

/** What a column renders: plain text, or elements the host built. */
export type TableCell = Child[] | string;

/** How a column is typed; `text` is the default. */
export type TableColumnKind = "text" | "number" | "date" | "actions";

/** Which edge of the cell the content sits against. */
export type TableAlign = "start" | "center" | "end";

/** One column of the table. `id` is identity; `header` is what the header shows. */
export interface TableColumn {
  /** Identity, matching `cells` by position only — ids are for keys and reports. */
  readonly id: string;
  /** Header label. For a sortable column it is also the button's name. */
  readonly header: string;
  /** Semantic kind; decides the default alignment and the `data-kind` value. */
  readonly kind?: TableColumnKind;
  /** Overrides the kind's default alignment. */
  readonly align?: TableAlign;
  /** Fixed width, as a CSS length or a number of pixels. */
  readonly width?: string | number;
  /** Whether the header sorts. Defaults to false. */
  readonly sortable?: boolean;
  /**
   * Computes the cell from the row instead of reading `row.cells`.
   *
   * This is the seam for columns whose content is not data — an actions column
   * of buttons, a status column that picks an icon — where indexing
   * `row.cells` would make every row carry the same markup.
   */
  readonly cell?: (row: TableRow) => TableCell;
}

/** One row. `cells` lines up with `columns` by position. */
export interface TableRow {
  readonly id: string;
  readonly cells: readonly TableCell[];
  /** A disabled row is announced but is not focusable, selectable or activatable. */
  readonly disabled?: boolean;
}

/** The sort a header reports; undefined means "no column is sorted". */
export interface TableSort {
  readonly id: string;
  readonly direction: "asc" | "desc";
}

/**
 * The keys the table's cursor owns. The engine handles all of them: the table is
 * one column of rows, so Left/Right are not movements here and stay the
 * browser's, exactly as before the engine.
 */
const GRID_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/** The elements a press belongs to rather than to the row: a control inside a
 * cell must keep its own click and double click. */
const CONTROL_SELECTOR =
  "button, a[href], input, select, textarea, [role='button'], [role='checkbox'], [role='link']";

function kindOf(column: TableColumn): TableColumnKind {
  return column.kind ?? "text";
}

/** The alignment a column renders with: explicit first, then the kind's habit. */
function alignOf(column: TableColumn): TableAlign {
  if (column.align !== undefined) {
    return column.align;
  }
  const kind = kindOf(column);
  return kind === "number" || kind === "actions" ? "end" : "start";
}

/** The inline width a header carries, or undefined when the column is elastic. */
function widthStyle(width: string | number | undefined): string | undefined {
  if (width === undefined) {
    return undefined;
  }
  if (typeof width === "string") {
    return width.trim() === "" ? undefined : "width: " + width;
  }
  if (!Number.isFinite(width) || width <= 0) {
    return undefined;
  }
  return "width: " + width + "px";
}

/** A cell as children. A missing cell renders nothing; a string is text. */
function cellChildren(value: TableCell | undefined): Child[] {
  if (value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    return [...value];
  }
  return [value];
}

/** The selection modes the table offers. */
export type TableSelectionMode = "none" | "single" | "multiple";

const tableProps = {
  /** The columns, in render order. Ids must be unique. */
  columns: prop.list<TableColumn>([]),
  /** The rows, in render order. Ids must be unique. */
  rows: prop.list<TableRow>([]),
  /** Id of the sorted column, or "" for none. The table never sorts by itself. */
  sortedBy: prop.text(""),
  /** The direction the host sorted `sortedBy` in. */
  sortDirection: prop.choice(["asc", "desc"] as const, "asc"),
  /** Reports the sort the next press asks for, or undefined for "no sort". */
  onSortChange: prop.fn<(sort: TableSort | undefined) => void>(),
  /** Whether rows can be selected, and how many at once. */
  selection: prop.choice(["none", "single", "multiple"] as const, "none"),
  /** The host's selected ids; reported on, never changed here. */
  selected: prop.list<string>([]),
  /** Reports the next selection, in row order. */
  onChange: prop.fn<(ids: string[]) => void>().aliasedAs("onSelectionChange"),
  /** What the empty state says. */
  emptyLabel: prop.text("No rows"),
  /** Accessible name of the table. Hosts should pass one. */
  label: prop.text(""),
  /** A visible caption; it also names the table when `label` is absent. */
  caption: prop.text(""),
  /** Whether the header band sticks to the top of its scroll container. */
  stickyHeader: prop.boolean(true),
  /** Reports a row the user activated by double click or Enter. */
  onActivate: prop.fn<(id: string) => void>(),
  /** The accessible name of a row's selection control, used verbatim. Without
   * it the control is named after the row's first cell ("Select Ada Lovelace"),
   * or after its position ("Select row 3"): a checkbox per row that announces
   * only "checkbox" is an unnamed control, not a cosmetic detail. */
  selectionLabel: prop.fn<(row: TableRow, index: number) => string>(),
};

export const table = defineComponent({
  name: "table",
  props: tableProps,
  setup({ props, scope, signal }) {
    // The only state the table owns: the row the user moved to. Everything else
    // — sort, selection, disabled rows — is read from props on every render.
    const focused = signal<string | undefined>(undefined);
    let disposed = false;

    // Rows are focus targets, and a keyboard move happens before the render
    // that rewrites tabindex, so the handler needs the row element now. Refs
    // keep the map current as keyed rows are created and removed.
    const elements = new Map<string, HTMLElement>();
    const refs = new Map<string, (element: Element | null) => void>();

    const elementRef = (id: string): ((element: Element | null) => void) => {
      const existing = refs.get(id);
      if (existing !== undefined) {
        return existing;
      }
      const ref = (element: Element | null): void => {
        if (element === null) {
          elements.delete(id);
          return;
        }
        if (element instanceof HTMLElement) {
          elements.set(id, element);
        }
      };
      refs.set(id, ref);
      return ref;
    };

    /** The rows the cursor may stand on, in render order. */
    const enabledRows = (): TableRow[] =>
      props.peek().rows.filter((row) => row.disabled !== true);

    // The tab stop and every vertical move live in the grid engine. A table is
    // one column of rows, so the engine's row axis is the only axis it ever
    // uses; its column axis is what makes Home/End, the page step and the
    // disabled skip shared with the calendar and the tree-grid instead of a
    // fourth copy of the same arithmetic.
    const engine = createGridFocus({
      rows: () => enabledRows().length,
      columns: () => 1,
    });

    /**
     * The row carrying tabindex=0: the one the user moved to while it is still
     * rendered and enabled, else the first selected enabled row, else the first
     * enabled row. A host that removes the focused row would otherwise leave the
     * tab stop on a node that no longer exists.
     *
     * The priority is the table's, so it is decided here; where that row lands
     * is the engine's, so it is asked through focus(). A table whose every row
     * is disabled has no reachable row, so no row is tabbable: a tab stop that
     * goes nowhere is worse than none.
     */
    const roving = scope.computed<TableRow | undefined>(() => {
      const p = props();
      const enabled = p.rows.filter((row) => row.disabled !== true);
      if (enabled.length === 0) {
        return undefined;
      }
      const wanted = focused();
      let candidate =
        wanted === undefined ? -1 : enabled.findIndex((row) => row.id === wanted);
      if (candidate === -1) {
        candidate = enabled.findIndex((row) => p.selected.includes(row.id));
      }
      if (candidate === -1) {
        candidate = 0;
      }
      const landed = engine.focus(candidate, 0);
      return landed === undefined ? undefined : enabled[landed.row];
    });

    const rowById = (id: string): TableRow | undefined =>
      props.peek().rows.find((row) => row.id === id);

    const focusRow = (row: TableRow): void => {
      focused.set(row.id);
      elements.get(row.id)?.focus();
    };

    /** Puts the ids in row order, keeping unknown ids in the order they arrived. */
    const inRowOrder = (ids: readonly string[]): string[] => {
      const wanted = new Set(ids);
      const ordered: string[] = [];
      for (const row of props.peek().rows) {
        if (wanted.delete(row.id)) {
          ordered.push(row.id);
        }
      }
      for (const id of wanted) {
        ordered.push(id);
      }
      return ordered;
    };

    const reportSelection = (ids: readonly string[]): void => {
      const p = props.peek();
      if (disposed || p.selection === "none") {
        return;
      }
      p.onChange?.(inRowOrder(ids));
    };

    /** Toggles (multiple) or selects (single) one row. Disabled rows are inert. */
    const chooseRow = (row: TableRow): void => {
      const p = props.peek();
      if (disposed || p.selection === "none" || row.disabled === true) {
        return;
      }
      if (p.selection === "single") {
        if (p.selected.length === 1 && p.selected[0] === row.id) {
          return;
        }
        reportSelection([row.id]);
        return;
      }
      reportSelection(
        p.selected.includes(row.id)
          ? p.selected.filter((id) => id !== row.id)
          : [...p.selected, row.id],
      );
    };

    /**
     * Selects every enabled row, or clears them.
     *
     * "All" is a multiple-selection idea: in single mode the checkbox is
     * rendered (the column is there) but inert, because selecting four rows
     * would break the one-row invariant the host asked for.
     *
     * A disabled row that the host had selected survives both directions: the
     * press is about the rows a user can act on, and silently dropping a
     * selection the user cannot see or change would be a loss.
     */
    const chooseAllRows = (): void => {
      const p = props.peek();
      if (disposed || p.selection !== "multiple") {
        return;
      }
      const enabled = p.rows.filter((row) => row.disabled !== true);
      if (enabled.length === 0) {
        return;
      }
      const allSelected = enabled.every((row) => p.selected.includes(row.id));
      if (allSelected) {
        const selectable = new Set(enabled.map((row) => row.id));
        reportSelection(p.selected.filter((id) => !selectable.has(id)));
        return;
      }
      reportSelection([...p.selected, ...enabled.map((row) => row.id)]);
    };

    /** Reports the activation of a row; disabled rows cannot be activated. */
    const activateRow = (row: TableRow): void => {
      const p = props.peek();
      if (disposed || row.disabled === true) {
        return;
      }
      p.onActivate?.(row.id);
    };

    /** Cycles asc -> desc -> none, reporting what the host should render next. */
    const cycleSort = (id: string): void => {
      const p = props.peek();
      if (disposed) {
        return;
      }
      if (p.sortedBy !== id) {
        p.onSortChange?.({ id, direction: "asc" });
        return;
      }
      if (p.sortDirection === "asc") {
        p.onSortChange?.({ id, direction: "desc" });
        return;
      }
      p.onSortChange?.(undefined);
    };

    const isControl = (target: EventTarget | null): boolean =>
      target instanceof Element && target.closest(CONTROL_SELECTOR) !== null;

    const onRowClick = (row: TableRow, event: Event): void => {
      // A press on a control inside a cell belongs to that control, not to the
      // row: focusing the row would steal focus from the button the user hit.
      if (isControl(event.target)) {
        return;
      }
      focusRow(row);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      // The header owns its own keys; its handler runs before this one and
      // ArrowDown has already moved focus by the time this would look.
      if (target.closest("thead") !== null) {
        return;
      }
      const p = props.peek();
      const current = roving();
      if (current === undefined) {
        return;
      }
      const currentId = current.id;
      const key = event.key;

      // All six movement keys are the engine's. It owns the clamp, the page
      // step and the disabled skip; the component only maps the index it lands
      // on back to a row. A move blocked at an end is still a key the table
      // handles, so an arrow at the last row cannot scroll the page behind it.
      if (GRID_KEYS.has(key)) {
        if (!engine.key(key)) {
          return;
        }
        event.preventDefault();
        const landed = enabledRows()[engine.index()];
        if (landed !== undefined && landed.id !== currentId) {
          focusRow(landed);
        }
        return;
      }

      if (key === " " || key === "Spacebar") {
        const row = rowById(currentId);
        if (row === undefined || p.selection === "none") {
          return;
        }
        event.preventDefault();
        chooseRow(row);
        return;
      }

      if (key === "Enter") {
        const row = rowById(currentId);
        if (row === undefined) {
          return;
        }
        event.preventDefault();
        activateRow(row);
        return;
      }

      if (
        (key === "a" || key === "A") &&
        (event.ctrlKey || event.metaKey) &&
        p.selection === "multiple"
      ) {
        event.preventDefault();
        chooseAllRows();
      }
    };

    const onFocusIn = (event: Event): void => {
      if (disposed || !(event instanceof FocusEvent)) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const id = target.closest("[data-row]")?.getAttribute("data-row");
      if (id === null || id === undefined || id === "") {
        return;
      }
      if (focused.peek() !== id) {
        focused.set(id);
      }
    };

    return {
      mount() {
        return () => {
          // The element may outlive the instance; a handler reached afterwards
          // must not report to a host that already unmounted the table.
          disposed = true;
          elements.clear();
          refs.clear();
        };
      },
      view(): Description {
        const p = props();
        const selection = p.selection;
        const rows = p.rows;
        const columns = p.columns;
        // The engine's index is the tab stop; the row it names is the one to
        // render tabindex=0 on, so there is no second copy of "which row".
        const tabStop = roving();
        const enabled = rows.filter((row) => row.disabled !== true);
        const selectedEnabled = enabled.filter((row) => p.selected.includes(row.id));
        const allSelected = enabled.length > 0 && selectedEnabled.length === enabled.length;
        const someSelected = selectedEnabled.length > 0 && !allSelected;
        const interactive = selection !== "none" || p.onActivate !== undefined;
        const columnCount = columns.length + (selection === "none" ? 0 : 1);

        const selectionCheckbox = (
          state: "checked" | "unchecked" | "indeterminate",
          extras: Record<string, string | undefined>,
          onClick: (event: Event) => void,
        ): Description => ({
          tag: "span",
          attrs: {
            role: "checkbox",
            "aria-checked": state === "indeterminate" ? "mixed" : state === "checked" ? "true" : "false",
            "data-state": state,
            "data-indeterminate": state === "indeterminate" ? "" : undefined,
            ...extras,
          },
          on: { click: onClick },
        });

        const headerCells: Child[] = [];
        if (selection !== "none") {
          // The control only means something when several rows can be picked;
          // otherwise it is announced as unavailable rather than lying about
          // what a press would do.
          const selectAllDisabled = enabled.length === 0 || selection !== "multiple";
          const selectAllState =
            selection === "multiple"
              ? someSelected
                ? "indeterminate"
                : allSelected
                  ? "checked"
                  : "unchecked"
              : "unchecked";
          headerCells.push({
            tag: "th",
            key: "selection",
            attrs: { scope: "col", "data-selection": "" },
            children: [
              selectionCheckbox(
                selectAllState,
                {
                  "aria-label": "Select all rows",
                  "aria-disabled": selectAllDisabled ? "true" : undefined,
                  "data-selection-all": "",
                  "data-disabled": selectAllDisabled ? "" : undefined,
                },
                (event) => {
                  event.stopPropagation();
                  chooseAllRows();
                },
              ),
            ],
          });
        }

        for (const column of columns) {
          const kind = kindOf(column);
          const sortable = column.sortable === true;
          const sorted = sortable && p.sortedBy === column.id;
          const sort = sorted
            ? p.sortDirection === "desc"
              ? "descending"
              : "ascending"
            : "none";
          const header: Child = column.header;
          headerCells.push({
            tag: "th",
            key: "col:" + column.id,
            attrs: {
              scope: "col",
              "data-column": column.id,
              "data-kind": kind,
              "data-align": alignOf(column),
              "data-sortable": sortable ? "" : undefined,
              "aria-sort": sortable ? sort : undefined,
              style: widthStyle(column.width),
            },
            children: [
              sortable
                ? {
                    tag: "button",
                    attrs: {
                      type: "button",
                      "data-sort": column.id,
                      "data-direction": sorted ? p.sortDirection : undefined,
                    },
                    on: {
                      click: (event) => {
                        event.stopPropagation();
                        cycleSort(column.id);
                      },
                      keydown: (event) => {
                        if (!(event instanceof KeyboardEvent)) {
                          return;
                        }
                        if (
                          event.key === "Enter" ||
                          event.key === " " ||
                          event.key === "Spacebar"
                        ) {
                          // The press is handled here: a native button would
                          // also synthesize a click of its own.
                          event.preventDefault();
                          cycleSort(column.id);
                          return;
                        }
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          const first = enabled[0];
                          if (first !== undefined) {
                            focusRow(first);
                          }
                        }
                      },
                    },
                    children: [column.header],
                  }
                : header,
            ],
          });
        }

        /**
         * The name a row's selection control announces. The host's callback names
         * it outright; otherwise the row's own first cell identifies it, because
         * "select this row" is only useful when the row says which one it is.
         */
        const rowSelectionName = (row: TableRow, index: number): string => {
          const custom = p.selectionLabel?.(row, index);
          if (custom !== undefined && custom.trim() !== "") {
            return custom.trim();
          }
          const first = columns[0];
          const value =
            first === undefined
              ? undefined
              : first.cell !== undefined
                ? first.cell(row)
                : row.cells[0];
          const identity =
            typeof value === "string" && value.trim() !== ""
              ? value.trim()
              : `row ${index + 1}`;
          return `Select ${identity}`;
        };

        const bodyRows: Child[] = rows.map((row, index) => {
          const selected = p.selected.includes(row.id);
          const disabled = row.disabled === true;
          const cells: Child[] = [];

          if (selection !== "none") {
            cells.push({
              tag: "td",
              key: "selection",
              attrs: { "data-selection": "" },
              children: [
                selectionCheckbox(
                  selected ? "checked" : "unchecked",
                  {
                    "aria-label": rowSelectionName(row, index),
                    "aria-disabled": disabled ? "true" : undefined,
                    "data-row-selection": "",
                    "data-disabled": disabled ? "" : undefined,
                  },
                  (event) => {
                    event.stopPropagation();
                    chooseRow(row);
                  },
                ),
              ],
            });
          }

          for (const [index, column] of columns.entries()) {
            const value = column.cell !== undefined ? column.cell(row) : row.cells[index];
            cells.push({
              tag: "td",
              key: "cell:" + column.id,
              attrs: {
                "data-column": column.id,
                "data-kind": kindOf(column),
                "data-align": alignOf(column),
              },
              children: cellChildren(value),
            });
          }

          return {
            tag: "tr",
            key: row.id,
            ref: elementRef(row.id),
            attrs: {
              "data-row": row.id,
              "aria-selected": selection === "none" ? undefined : selected ? "true" : "false",
              "data-selected": selected ? "" : undefined,
              "aria-disabled": disabled ? "true" : undefined,
              "data-disabled": disabled ? "" : undefined,
              tabindex: row.id === tabStop?.id ? 0 : -1,
            },
            on: {
              click: (event) => onRowClick(row, event),
              dblclick: (event) => {
                if (!isControl(event.target)) {
                  activateRow(row);
                }
              },
            },
            children: cells,
          };
        });

        if (rows.length === 0) {
          bodyRows.push({
            tag: "tr",
            key: "empty",
            attrs: { "data-empty": "" },
            children: [
              {
                tag: "td",
                attrs: {
                  colspan: Math.max(columnCount, 1),
                  role: "status",
                  "data-empty": "",
                },
                children: [p.emptyLabel],
              },
            ],
          });
        }

        const children: Child[] = [];
        if (p.caption !== "") {
          children.push({ tag: "caption", key: "caption", attrs: { "data-part": "caption" }, children: [p.caption] });
        }
        children.push(
          {
            tag: "thead",
            attrs: { "data-part": "head", "data-sticky": p.stickyHeader ? "" : undefined },
            children: [{ tag: "tr", children: headerCells }],
          },
          { tag: "tbody", attrs: { "data-part": "body" }, children: bodyRows },
        );

        return {
          tag: "table",
          attrs: {
            role: interactive ? "grid" : "table",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-multiselectable": selection === "multiple" ? "true" : undefined,
            "data-selection": selection,
            "data-empty": rows.length === 0 ? "" : undefined,
          },
          on: { keydown: onKeyDown, focusin: onFocusIn },
          children,
        };
      },
    };
  },
});
