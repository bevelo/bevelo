// The pure logic of the `table` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Child, Description } from "../description";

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
