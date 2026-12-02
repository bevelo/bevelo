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
// Internal module: not a public subpath.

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
  /**
   * A branch whose children are not known yet: it expands like a parent while
   * `children` is empty, so an async tree can load them when it opens.
   */
  readonly branch?: boolean;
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
      const hasChildren =
        item.branch === true || (item.children !== undefined && item.children.length > 0);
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

/** How a row press changes the selection: one row, a toggled set, or none at all. */
export type TreeSelectionMode = "single" | "multiple" | "none";

/** A selection value as a list: a single id, a list of ids, or nothing. */
export function treeSelectionIds(value: string | readonly string[] | null | undefined): string[] {
  if (value === undefined || value === null) return [];
  return typeof value === "string" ? [value] : [...value];
}

/** What one row press does to the selection, and which reports it makes. */
export interface TreeSelectStep {
  /** The next selected ids; undefined when the press leaves the selection alone. */
  readonly selected: readonly string[] | undefined;
  /** Whether the press reports `onSelect(id)`. */
  readonly select: boolean;
  /** Whether the press reports `onAction(id, details)`. */
  readonly action: boolean;
}

/**
 * One row press under a selection mode.
 *
 * `none` selects nothing and only reports the action; `multiple` toggles the
 * row in the set and reports the selection; `single` replaces the selection
 * and reports both. An unknown mode is `single`, the default.
 */
export function treeSelectStep(
  mode: string | undefined,
  selected: readonly string[],
  id: string,
): TreeSelectStep {
  if (mode === "none") return { selected: undefined, select: false, action: true };
  if (mode === "multiple") {
    return { selected: toggleTreeId(selected, id), select: true, action: false };
  }
  return { selected: [id], select: true, action: true };
}

/** The list with `id` removed when present, appended when not. */
export function toggleTreeId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id];
}

/** Every id that owns children or is marked `branch`, depth first. */
export function treeBranchIds(items: readonly TreeItem[]): string[] {
  const out: string[] = [];
  const walk = (list: readonly TreeItem[]): void => {
    for (const item of list) {
      const children = item.children ?? [];
      if (item.branch === true || children.length > 0) out.push(item.id);
      walk(children);
    }
  };
  walk(items);
  return out;
}

/** The ids of a node's ancestors, outermost first; empty for a root or an unknown id. */
export function treeAncestorIds(items: readonly TreeItem[], id: string): string[] {
  const walk = (list: readonly TreeItem[], trail: readonly string[]): string[] | undefined => {
    for (const item of list) {
      if (item.id === id) return [...trail];
      if (item.children !== undefined) {
        const found = walk(item.children, [...trail, item.id]);
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };
  return walk(items, []) ?? [];
}

/** The ids `next` adds to `previous`: the branches one expansion change opened. */
export function treeOpenedIds(previous: readonly string[], next: readonly string[]): string[] {
  return next.filter((id) => !previous.includes(id));
}

/**
 * A tree from slash-separated paths: one node per segment, its id the path up
 * to it and its label the segment. Trailing slashes and empty paths are
 * ignored; paths that share a prefix share its nodes.
 */
export function treeFromPaths(paths: readonly string[]): TreeItem[] {
  interface Draft {
    readonly id: string;
    readonly label: string;
    readonly children: Draft[];
    readonly bySegment: Map<string, Draft>;
  }
  const roots: Draft[] = [];
  const rootIndex = new Map<string, Draft>();
  for (const raw of paths) {
    const clean = raw.replace(/\/+$/u, "");
    if (clean === "") continue;
    let list = roots;
    let index = rootIndex;
    let prefix = "";
    for (const segment of clean.split("/")) {
      prefix = prefix === "" ? segment : prefix + "/" + segment;
      let node = index.get(segment);
      if (node === undefined) {
        node = { id: prefix, label: segment, children: [], bySegment: new Map() };
        index.set(segment, node);
        list.push(node);
      }
      list = node.children;
      index = node.bySegment;
    }
  }
  const finish = (draft: Draft): TreeItem =>
    draft.children.length > 0
      ? { id: draft.id, label: draft.label, children: draft.children.map(finish) }
      : { id: draft.id, label: draft.label };
  return roots.map(finish);
}

