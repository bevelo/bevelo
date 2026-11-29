// The pure logic of the `tree-grid` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Child } from "../description";
import type { TreeItem, TreeRow } from "./tree-logic";

// A tree-grid: a tree flattened into rows, with a column grid laid over them.
//
// The rows are the same flattened run tree.ts renders — tree-grid imports
// flattenTree instead of walking the data again, so the two can never disagree
// about which nodes are visible, what depth a row is at or what "disabled"
// means (it inherits down a subtree). What this component adds is columns: a
// header row, and a cell per column per row from the column's cell(item).
//
// Three decisions worth naming:
//
// - The first column is never data. It always renders the expand/collapse
//   twisty and the node's label, which is what makes the row a tree row; a
//   column[0].cell would have nowhere to put the twisty, so it is ignored. The
//   remaining columns take cell(item) and render nothing when it is absent,
//   rather than inventing a value out of the item.
// - Sorting is not here. The table has sortedBy/sortDirection/onSortChange;
//   the tree-grid's spec gives it none of those, so a sortable header would be
//   a button that reports nothing. Headers stay static th[scope=col] and carry
//   data-kind/data-align for the host's stylesheet.
// - Expansion and selection are the host's when it passes expanded/selected,
//   and internal otherwise, exactly like tree.ts. The api exists so a host that
//   controls them can still ask what is on screen (visibleIds) or drive a row
//   (toggle) without synthesising a click.
//
// @stable — follows semver.


/** One column of the grid over the tree. The shape mirrors the table's column
 * (id, header, kind, align, width, cell); the cell receives the tree item for
 * the row, not the table's Row record, because the tree's data is TreeItem. */
export interface TreeGridColumn {
  /** Identity, also written as data-column on the header and every cell. */
  readonly id: string;
  /** Header text. */
  readonly header: string;
  /** What sort of value the column shows; stylesheets hook data-kind. */
  readonly kind?: "text" | "number" | "date" | "actions";
  /** Horizontal alignment; written as data-align, not as a style. */
  readonly align?: "left" | "center" | "right";
  /** Preferred width: a number is pixels, a string is passed through as CSS. */
  readonly width?: number | string;
  /** The cell content for a row. Absent means the cell is empty. */
  readonly cell?: (item: TreeItem) => readonly Child[] | string;
}

/** The visible rows of a tree-grid are the tree's rows plus their cells. The
 * flattening itself is tree.ts's, so no second row type is introduced. */

const FALLBACK_COLUMN: TreeGridColumn = { id: "label", header: "" };

/**
 * The keys the row cursor owns. Left/Right are the tree's (expand, collapse,
 * parent, first child), not a grid movement, so they never reach the engine.
 */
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

/** The ids a tree starts expanded: prop defaults plus each item's own flag.
 * Used only until the host passes expanded; the tree keeps the same rule. */
function initialExpanded(items: readonly TreeItem[], defaults: readonly string[]): string[] {
  const ids = new Set(defaults);
  const walk = (list: readonly TreeItem[]): void => {
    for (const item of list) {
      if (item.expanded === true) ids.add(item.id);
      if (item.children !== undefined) walk(item.children);
    }
  };
  walk(items);
  return [...ids];
}

function widthStyle(width: number | string | undefined): string | undefined {
  if (width === undefined) return undefined;
  return typeof width === "number" ? "width: " + Math.max(0, width) + "px" : "width: " + width;
}

/** Cells hand back Child[] or a plain string; the render tree takes both, but
 * as one flat list. */
function cellChildren(value: readonly Child[] | string | undefined): Child[] {
  if (value === undefined) return [];
  return typeof value === "string" ? [value] : [...value];
}
