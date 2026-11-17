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

import { defineComponent, prop } from "../component";
import { createGridFocus } from "../engines/grid";
import type { Child } from "../render";
import { flattenTree } from "./tree";
import type { TreeItem, TreeRow } from "./tree";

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

const treeGridProps = {
  /** The column grid over the tree. The first column renders the tree itself. */
  columns: prop.list<TreeGridColumn>([]),
  /** The tree data. The component renders the visible part of it. */
  items: prop.list<TreeItem>([]),
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded: prop.data<readonly string[]>(),
  /** What is expanded when the host does not control it. */
  defaultExpanded: prop.list<string>([]),
  /** Whether rows can be selected, and how many at once. */
  selection: prop.choice(["none", "single", "multiple"], "none"),
  /** The host's selected ids. A present value makes selection controlled. */
  selected: prop.data<readonly string[]>(),
  /** Accessible name of the grid. */
  label: prop.text(""),
  /** Visible caption under the grid. */
  caption: prop.text(""),
  /** Releases the host's sticky header styles; the component only reports it. */
  stickyHeader: prop.boolean(true),
  /** Text of the empty state row. */
  emptyLabel: prop.text("No rows"),
  /** Indentation per level, in pixels, applied to the first column. */
  indent: prop.number(16),
  /** Reports the next expanded ids; the host owns what follows. */
  onExpandedChange: prop.fn<(ids: string[]) => void>(),
  /** Reports the next selected ids; the host owns what follows. */
  onChange: prop.fn<(ids: string[]) => void>().aliasedAs("onSelectionChange"),
};

export const treeGrid = defineComponent({
  name: "tree-grid",
  props: treeGridProps,
  setup({ props, scope, signal }) {
    const internalExpanded = signal<readonly string[]>(
      initialExpanded(props.peek().items, props.peek().defaultExpanded),
    );
    const internalSelected = signal<readonly string[]>([]);
    /** The row the user last moved to; the view resolves it to a live row. */
    const focused = signal<string | undefined>(undefined);

    const elements = new Map<string, HTMLElement>();
    const refs = new Map<string, (element: Element | null) => void>();

    /** Ids the grid is expanded on: the host's when controlled, else its own. */
    const expandedIds = (): readonly string[] => {
      const controlled = props().expanded;
      return controlled ?? internalExpanded();
    };

    const expandedSet = (): ReadonlySet<string> => new Set(expandedIds());

    const rows = scope.computed<TreeRow[]>(() =>
      flattenTree(props().items, expandedSet(), false),
    );

    /** Ids the grid is selected on: the host's when controlled, else its own. */
    const selectedIds = (): readonly string[] => {
      const controlled = props().selected;
      return controlled ?? internalSelected();
    };

    /** The visible rows the cursor may stand on, in render order. */
    const enabledRows = (): TreeRow[] => rows().filter((row) => !row.disabled);

    // The tab stop and the vertical moves come from the grid engine: the
    // tree-grid is one column of rows, and the engine's clamp, page step and
    // disabled skip are the table's too. Left/Right stay the tree's.
    const engine = createGridFocus({
      rows: () => enabledRows().length,
      columns: () => 1,
    });

    /**
     * The row carrying tabindex=0: the row the user moved to while it is
     * visible and enabled, else the host's first selected row, else the first
     * usable row. Rows removed by a collapse therefore never keep the tab stop.
     *
     * The priority is the tree-grid's, so it is decided here; where the chosen
     * row lands is the engine's, so it is asked through focus().
     */
    const roving = scope.computed<TreeRow | undefined>(() => {
      const enabled = rows().filter((row) => !row.disabled);
      if (enabled.length === 0) return undefined;
      const wanted = focused();
      let candidate =
        wanted === undefined ? -1 : enabled.findIndex((entry) => entry.item.id === wanted);
      if (candidate === -1) {
        const selection = selectedIds();
        candidate = enabled.findIndex((entry) => selection.includes(entry.item.id));
      }
      if (candidate === -1) candidate = 0;
      const landed = engine.focus(candidate, 0);
      return landed === undefined ? undefined : enabled[landed.row];
    });

    const elementRef = (id: string): ((element: Element | null) => void) => {
      const existing = refs.get(id);
      if (existing !== undefined) return existing;
      const ref = (element: Element | null): void => {
        if (element === null) {
          elements.delete(id);
          return;
        }
        if (element instanceof HTMLElement) elements.set(id, element);
      };
      refs.set(id, ref);
      return ref;
    };

    const focusRow = (row: TreeRow | undefined): void => {
      if (row === undefined) return;
      focused.set(row.item.id);
      elements.get(row.item.id)?.focus();
    };

    const rowById = (id: string): TreeRow | undefined =>
      rows().find((row) => row.item.id === id);

    /** Writes an expansion change, and reports it in both controlled modes. */
    const setExpanded = (id: string, expand: boolean): void => {
      const current = expandedIds();
      const next = expand
        ? current.includes(id)
          ? [...current]
          : [...current, id]
        : current.filter((entry) => entry !== id);
      const unchanged =
        next.length === current.length && next.every((entry) => current.includes(entry));
      if (unchanged) return;
      if (props.peek().expanded === undefined) internalExpanded.set(next);
      props.peek().onExpandedChange?.([...next]);
    };

    /** Writes a selection change, and reports it in both controlled modes. */
    const setSelected = (ids: readonly string[]): void => {
      const current = selectedIds();
      const unchanged = ids.length === current.length && ids.every((id) => current.includes(id));
      if (unchanged) return;
      if (props.peek().selected === undefined) internalSelected.set([...ids]);
      props.peek().onChange?.([...ids]);
    };

    /** Space, click and Enter-on-a-leaf all mean this: toggle the row in the
     * selection the current mode allows. A disabled row is announced but never
     * selected, matching the tree's rule. */
    const toggleSelected = (row: TreeRow): void => {
      const p = props.peek();
      if (p.selection === "none" || row.disabled) return;
      const id = row.item.id;
      const current = selectedIds();
      if (p.selection === "single") {
        setSelected(current.includes(id) ? [] : [id]);
        return;
      }
      setSelected(
        current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
      );
    };

    /** The twisty: expands or collapses, and never selects the row it sits in. */
    const onToggle = (row: TreeRow, event: Event): void => {
      event.stopPropagation();
      if (row.disabled) return;
      setExpanded(row.item.id, !row.expanded);
    };

    const onRowClick = (row: TreeRow): void => {
      if (row.disabled) return;
      focused.set(row.item.id);
      elements.get(row.item.id)?.focus();
      toggleSelected(row);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent)) return;
      const key = event.key;
      const all = rows();
      const current = roving();
      if (current === undefined) return;

      // The engine owns the vertical cursor and the page step. A move blocked at
      // an end is still a key the grid handles, so an arrow at the last row
      // cannot scroll the page behind it.
      if (GRID_KEYS.has(key)) {
        if (!engine.key(key)) return;
        event.preventDefault();
        const landed = enabledRows()[engine.index()];
        if (landed !== undefined) focusRow(landed);
        return;
      }

      let handled = true;

      if (key === "ArrowRight") {
        // APG tree grid: closed parent opens, open parent moves into its first
        // child. Nothing happens on a leaf, which has nowhere to go.
        if (current.hasChildren && !current.expanded) {
          setExpanded(current.item.id, true);
        } else if (current.hasChildren) {
          const firstChild = all
            .slice(all.indexOf(current) + 1)
            .find((row) => row.level === current.level + 1 && !row.disabled);
          focusRow(firstChild);
        }
      } else if (key === "ArrowLeft") {
        if (current.hasChildren && current.expanded) {
          setExpanded(current.item.id, false);
        } else if (current.parentId !== undefined) {
          focusRow(enabledRows().find((row) => row.item.id === current.parentId));
        }
      } else if (key === "Enter") {
        // A parent row's activation is opening it; a leaf has no children, so
        // its activation is choosing it.
        if (current.hasChildren) {
          setExpanded(current.item.id, !current.expanded);
        } else {
          toggleSelected(current);
        }
      } else if (key === " " || key === "Spacebar") {
        toggleSelected(current);
      } else {
        handled = false;
      }

      if (handled) event.preventDefault();
    };

    const onFocusIn = (event: Event): void => {
      if (!(event instanceof FocusEvent)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const id = target.closest("[data-id]")?.getAttribute("data-id");
      if (id !== null && id !== undefined) focused.set(id);
    };

    return {
      api: {
        /** The ids the grid is expanded on as it renders them. */
        expandedIds(): string[] {
          return [...expandedSet()];
        },
        /** The ids of the rows that exist in the DOM right now. */
        visibleIds(): string[] {
          return rows().map((row) => row.item.id);
        },
        /** The ids the grid is selected on as it renders them. */
        selectedIds(): string[] {
          return [...selectedIds()];
        },
        /** Expands or collapses a row, exactly as its twisty would. */
        toggle(id: string): void {
          const row = rowById(id);
          if (row === undefined || !row.hasChildren || row.disabled) return;
          setExpanded(id, !row.expanded);
        },
      },
      view() {
        const p = props();
        const columns = p.columns.length === 0 ? [FALLBACK_COLUMN] : [...p.columns];
        const first = columns[0] ?? FALLBACK_COLUMN;
        const rest = columns.slice(1);
        const indent = Math.max(0, finite(p.indent));
        // The engine's index is the tab stop; the row it names is rendered
        // tabindex=0, so the view holds no second copy of "which row".
        const tabStop = roving();
        const selected = new Set(selectedIds());
        const selectable = p.selection !== "none";
        const all = rows();

        const headerCells: Child[] = columns.map((column) => ({
          tag: "th",
          key: column.id,
          attrs: {
            role: "columnheader",
            scope: "col",
            "data-column": column.id,
            "data-kind": column.kind ?? "text",
            "data-align": column.align,
            style: widthStyle(column.width),
          },
          children: [column.header],
        }));

        const bodyChildren: Child[] =
          all.length === 0
            ? [
                {
                  tag: "tr",
                  attrs: { role: "row" },
                  children: [
                    {
                      tag: "td",
                      attrs: { role: "gridcell", colspan: columns.length },
                      children: [
                        {
                          tag: "span",
                          attrs: { role: "status", "data-empty": "" },
                          children: [p.emptyLabel],
                        },
                      ],
                    },
                  ],
                },
              ]
            : all.map((row) => {
                const id = row.item.id;
                const expanded = row.hasChildren ? (row.expanded ? "true" : "false") : undefined;
                const chosen = selectable && selected.has(id);
                return {
                  tag: "tr",
                  key: id,
                  ref: elementRef(id),
                  attrs: {
                    role: "row",
                    "aria-level": row.level,
                    // Only a row that owns a subtree claims an expansion state;
                    // aria-expanded on a leaf would promise children it has not.
                    "aria-expanded": expanded,
                    // With selection="none" no row is selectable, so "not
                    // selected" is not information a screen reader can act on.
                    "aria-selected": selectable ? (chosen ? "true" : "false") : undefined,
                    "aria-disabled": row.disabled ? "true" : undefined,
                    tabindex: tabStop?.item.id === id ? 0 : -1,
                    "data-id": id,
                    "data-level": row.level,
                    "data-expanded": expanded,
                    "data-selected": chosen ? "" : undefined,
                    "data-disabled": row.disabled ? "" : undefined,
                  },
                  on: {
                    click: () => {
                      onRowClick(row);
                    },
                  },
                  children: [
                    {
                      tag: "td",
                      attrs: { role: "gridcell", "data-column": first.id },
                      children: [
                        {
                          tag: "span",
                          attrs: {
                            style: "padding-left: " + (row.level - 1) * indent + "px",
                          },
                          children: [
                            row.hasChildren
                              ? {
                                  tag: "button",
                                  attrs: {
                                    type: "button",
                                    "aria-label": row.expanded ? "Collapse" : "Expand",
                                    "aria-expanded": row.expanded ? "true" : "false",
                                    // The row is the tab stop; a tabbable
                                    // button per row would multiply the tab
                                    // stops the roving pattern exists to avoid.
                                    tabindex: -1,
                                    "data-toggle": "",
                                  },
                                  on: {
                                    click: (event: Event) => {
                                      onToggle(row, event);
                                    },
                                  },
                                  children: [],
                                }
                              : {
                                  // Keeps a leaf's label aligned with its
                                  // siblings' instead of shifting it left.
                                  tag: "span",
                                  attrs: {
                                    "aria-hidden": "true",
                                    "data-toggle-placeholder": "",
                                    style: "display: inline-block; width: 16px",
                                  },
                                  children: [],
                                },
                            row.item.label,
                          ],
                        },
                      ],
                    },
                    ...rest.map((column) => ({
                      tag: "td",
                      key: column.id,
                      attrs: { role: "gridcell", "data-column": column.id },
                      children: cellChildren(column.cell?.(row.item)),
                    })),
                  ],
                };
              });

        return {
          tag: "table",
          attrs: {
            role: "treegrid",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-multiselectable": p.selection === "multiple" ? "true" : undefined,
            "data-selection": p.selection,
            "data-sticky-header": p.stickyHeader ? "" : undefined,
          },
          on: {
            keydown: onKeyDown,
            focusin: onFocusIn,
          },
          children: [
            ...(p.caption === ""
              ? []
              : [{ tag: "caption", attrs: { "data-part": "caption" }, children: [p.caption] } satisfies Child]),
            {
              tag: "thead",
              attrs: { "data-part": "head" },
              children: [
                {
                  tag: "tr",
                  attrs: { role: "row" },
                  children: headerCells,
                },
              ],
            },
            { tag: "tbody", attrs: { "data-part": "body" }, children: bodyChildren },
          ],
        };
      },
    };
  },
});
