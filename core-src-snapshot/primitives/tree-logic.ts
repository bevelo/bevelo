// The pure logic of the `tree` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A tree: a flat list of rows that describes a nested data set, with one roving
// tab stop and the WAI-ARIA treeview keyboard contract.
//
// The rows are flattened from the visible part of the data on every render, and
// the DOM is a plain list of treeitems carrying aria-level. Rejected: nested
// ul/li markup, which would make "the next visible row" a DOM walk this
// component cannot express as one array, and every arrow key would then need to
// reason about the shape of the tree instead of about a list.
//
// Expansion is the only state the component owns; selection is the host's
// (`selected` in, `onSelect` out), because a tree that kept its own selection
// would disagree with the host the first time the host cleared it. `expanded`
// works the same way: when it is present the host is in charge, and the internal
// copy only exists for uncontrolled use.
//
// @stable — follows semver.


/** One node. The id is identity; the label is what the row shows. */
export interface TreeItem {
  readonly id: string;
  readonly label: string;
  /** Rows shown under this one. An empty list makes it a leaf. */
  readonly children?: readonly TreeItem[];
  /** A disabled row is announced but is not focusable, expandable or selectable. */
  readonly disabled?: boolean;
  /** Initial expanded state, used only while the host does not control `expanded`. */
  readonly expanded?: boolean;
}

/** A visible row: one node with the facts the keyboard and the markup need. */
export interface TreeRow {
  readonly item: TreeItem;
  /** 1 for a root row, 2 for its children, and so on. */
  readonly level: number;
  readonly parentId: string | undefined;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  /** True when this row, or any of its ancestors, is disabled. */
  readonly disabled: boolean;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Flattens the visible rows, depth first.
 *
 * A node's children are visible only while it is expanded, which is what makes
 * "the next row" the neighbour in this array. Disabled is inherited: a subtree
 * under a disabled parent is part of a widget that cannot be used, so marking
 * only the parent would leave focusable rows inside an inert branch.
 */
export function flattenTree(
  items: readonly TreeItem[],
  expanded: ReadonlySet<string>,
  disabled: boolean,
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (
    list: readonly TreeItem[],
    level: number,
    parentId: string | undefined,
    ancestorDisabled: boolean,
  ): void => {
    for (const item of list) {
      const rowDisabled = ancestorDisabled || item.disabled === true;
      const hasChildren = item.children !== undefined && item.children.length > 0;
      const isExpanded = hasChildren && expanded.has(item.id);
      rows.push({
        item,
        level,
        parentId,
        hasChildren,
        expanded: isExpanded,
        disabled: rowDisabled,
      });
      if (isExpanded && item.children !== undefined) {
        walk(item.children, level + 1, item.id, rowDisabled);
      }
    }
  };
  walk(items, 1, undefined, disabled);
  return rows;
}

/** The ids a tree starts expanded: the prop defaults plus each item's own flag. */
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

/** The ancestor ids of a node, outermost first; undefined when it is not there. */
function pathTo(items: readonly TreeItem[], id: string): string[] | undefined {
  for (const item of items) {
    if (item.id === id) return [];
    if (item.children !== undefined) {
      const rest = pathTo(item.children, id);
      if (rest !== undefined) return [item.id, ...rest];
    }
  }
  return undefined;
}
