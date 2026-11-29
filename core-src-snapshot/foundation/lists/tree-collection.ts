// The tree's shape as data. A nested data set becomes one flat run in draw order
// with each node's parent, depth, place and whether it can open; a set of expanded
// ids turns that run into the rows a renderer creates; and the moves between those
// rows — parent, child, sibling — are steps over the same array. tree.ts already
// carries a private `flattenTree` for the middle of that, and tree-grid imports it
// so the two cannot disagree; this is the version a host can use for a menu, an
// outline or verdeln's collection-view, and the one that grows the links tri-state
// checks need (ancestors, descendants, inherited disabled).
//
// Three decisions shape the file.
//
// The collection is plain data with maps, not a getter object. "The parent of this
// id" is asked once per visible row per frame, and a map read says what it costs; the
// reference's `createTreeCollection` returns methods, which reads the same at the
// call site while hiding both the cost and the fact that a test can compare two
// collections. Rejected alternative: closures over the data.
//
// A node is expandable when it *declares* children, empty ones included. A branch
// whose children arrive from a request declares `children: []` and still draws a
// twisty; the tree component's `children.length > 0` rule is the one behaviour that
// changes when it moves onto this module. It is also why an empty branch checks like
// a leaf (see tree-checked).
//
// Expanding an id expands its ancestors with it. An id in the set under a collapsed
// parent is never drawn, so a search result, a restored value or an imperative "open
// this folder" would expand nothing and the row would stay invisible; every outline
// ships that bug once, and the fix belongs here rather than in each caller.
// Rejected alternative: leaving the set alone and documenting "expand the path
// first", which every caller then forgets.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { DEFAULT_OVERSCAN, listWindow } from "./windowing";
import type { ListWindow } from "./windowing";

/**
 * One node of tree data. The caller's own node shape extends this one: its
 * `children` are its own type, so a row hands back the object that was passed in
 * rather than a copy that loses the host's fields.
 * @experimental
 */
export interface TreeNode<Node extends TreeNode<Node>> {
  /** Identity. Unique in the tree; the first node with an id wins and later ones are dropped. */
  readonly id: string;
  /** The rows drawn under this one. Declared children, empty array included, make it expandable. */
  readonly children?: readonly Node[];
  /** Whether it cannot be operated. Inherited by everything under it. */
  readonly disabled?: boolean;
}

/**
 * Tree data with nothing attached: the shape to use when identity is all a row needs.
 * @experimental
 */
export type TreeData = TreeNode<TreeData>;

/**
 * A tree's structure, from its top-level nodes. Every lookup is a map read; the
 * nodes keep the order they were declared in, parents before children.
 * @experimental
 */
export interface TreeCollection<Node extends TreeNode<Node> = TreeData> {
  /** Every kept node, parents before their children, siblings in declared order. */
  readonly nodes: readonly Node[];
  /** The top-level nodes, in declared order. */
  readonly roots: readonly Node[];
  /** The node's parent, or `null` at the top level. Absent for an id the tree does not have. */
  readonly parentOf: ReadonlyMap<string, string | null>;
  /** A node's kept children: the ones this collection walked, so a dropped duplicate is not here. */
  readonly childrenOf: ReadonlyMap<string, readonly Node[]>;
  /** Depth in `aria-level` terms: 1 at the top level. */
  readonly depthOf: ReadonlyMap<string, number>;
  /** Whether the node declares children, empty ones included. */
  readonly expandableOf: ReadonlyMap<string, boolean>;
  /** Whether the node or an ancestor is disabled. */
  readonly disabledOf: ReadonlyMap<string, boolean>;
  /** The node object for an id, which is what a row hands back. */
  readonly nodeOf: ReadonlyMap<string, Node>;
}

/**
 * The structure of a nested data set, in one walk.
 *
 * A duplicate id is the data contradicting itself: the first node with that id is
 * kept and the later one is dropped, in its parent's child list as well as in the
 * maps. An id is identity for selection, checking and keyboard movement, so a second
 * node under it would be a second answer everywhere; either answer is a bug the host
 * has to fix, and dropping is the one that cannot link a row into two places.
 * @experimental
 */
export function treeCollection<Node extends TreeNode<Node> = TreeData>(
  items: readonly Node[],
): TreeCollection<Node> {
  const nodes: Node[] = [];
  const parentOf = new Map<string, string | null>();
  const childrenOf = new Map<string, readonly Node[]>();
  const depthOf = new Map<string, number>();
  const expandableOf = new Map<string, boolean>();
  const disabledOf = new Map<string, boolean>();
  const nodeOf = new Map<string, Node>();

  const walk = (
    list: readonly Node[],
    parentId: string | null,
    depth: number,
    disabled: boolean,
  ): Node[] => {
    const kept: Node[] = [];
    for (const node of list) {
      if (nodeOf.has(node.id)) {
        continue;
      }
      const rowDisabled = disabled || node.disabled === true;
      nodes.push(node);
      nodeOf.set(node.id, node);
      parentOf.set(node.id, parentId);
      depthOf.set(node.id, depth);
      expandableOf.set(node.id, node.children !== undefined);
      disabledOf.set(node.id, rowDisabled);
      const children = node.children;
      childrenOf.set(
        node.id,
        children === undefined ? [] : walk(children, node.id, depth + 1, rowDisabled),
      );
      kept.push(node);
    }
    return kept;
  };

  return {
    nodes,
    roots: walk(items, null, 1, false),
    parentOf,
    childrenOf,
    depthOf,
    expandableOf,
    disabledOf,
    nodeOf,
  };
}

/**
 * A row of the tree as it is drawn: which node, at what depth, and the three facts
 * a renderer and a keyboard need to decide about it.
 *
 * Named after the collection rather than `TreeRow` because tree.ts already publishes
 * its `flattenTree` rows under that name from the package root, and one name cannot
 * be two types; when the component moves onto `treeRows` the two are one type and the
 * name goes back.
 * @experimental
 */
export interface TreeCollectionRow<Node extends TreeNode<Node> = TreeData> {
  /** The object from the host's data, not a copy. */
  readonly node: Node;
  /** `node.id`, repeated because it is read more often than the node is. */
  readonly id: string;
  /** The parent's id, or `null` at the top level. */
  readonly parentId: string | null;
  /** 1 at the top level, as `aria-level` counts it. */
  readonly depth: number;
  /** Whether the row can open: it declared children, empty ones included. */
  readonly expandable: boolean;
  /** Whether it is open right now. Always false on a row that cannot open. */
  readonly expanded: boolean;
  /** Whether the row or an ancestor is disabled. Inherited, as the tree component's rows are. */
  readonly disabled: boolean;
  /** Place among the rows that are drawn, from 0, for a windowed renderer. */
  readonly index: number;
}

/**
 * The rows drawn when the branches in `expanded` are open, parents before children.
 *
 * `expanded` is the whole set, and rows are a projection of it: a collapse removes a
 * row and everything under it without touching the set, so reopening restores the
 * inner branches the reader had opened before (rejected alternative: dropping the
 * descendants' flags on collapse, which makes a trip through a sibling lose state).
 * @experimental
 */
export function treeRows<Node extends TreeNode<Node> = TreeData>(
  collection: TreeCollection<Node>,
  expanded: readonly string[],
): TreeCollectionRow<Node>[] {
  const open = new Set(expanded);
  const rows: TreeCollectionRow<Node>[] = [];
  const add = (list: readonly Node[], parentId: string | null, depth: number): void => {
    for (const node of list) {
      const expandable = collection.expandableOf.get(node.id) === true;
      const isExpanded = expandable && open.has(node.id);
      rows.push({
        node,
        id: node.id,
        parentId,
        depth,
        expandable,
        expanded: isExpanded,
        disabled: collection.disabledOf.get(node.id) === true,
        index: rows.length,
      });
      if (isExpanded) {
        add(collection.childrenOf.get(node.id) ?? [], node.id, depth + 1);
      }
    }
  };
  add(collection.roots, null, 1);
  return rows;
}

/**
 * The expanded ids after opening one. The node's ancestors are added with it, so the
 * row is drawable immediately; ids already in the set keep their place and a set that
 * needs nothing back is returned unchanged, by reference, so a renderer comparing
 * props sees no change.
 * @experimental
 */
export function treeExpand<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  expanded: readonly string[],
  id: string,
): readonly string[] {
  if (!collection.parentOf.has(id)) {
    return expanded;
  }
  const missing: string[] = [];
  const seen = new Set(expanded);
  for (
    let up = collection.parentOf.get(id) ?? null;
    up !== null;
    up = collection.parentOf.get(up) ?? null
  ) {
    if (!seen.has(up)) {
      seen.add(up);
      missing.unshift(up);
    }
  }
  if (!seen.has(id)) {
    missing.push(id);
  }
  return missing.length === 0 ? expanded : [...expanded, ...missing];
}

/**
 * The expanded ids after closing one. Only the node leaves the set: its descendants
 * stay flagged, so reopening it restores the branches the reader had opened inside it,
 * and closing a branch that is already closed changes nothing.
 * @experimental
 */
export function treeCollapse<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  expanded: readonly string[],
  id: string,
): readonly string[] {
  if (!collection.parentOf.has(id) || !expanded.includes(id)) {
    return expanded;
  }
  return expanded.filter((entry) => entry !== id);
}

/**
 * The expanded ids after pressing a row's twisty: open it (and its ancestors) if it is
 * closed, close it if it is open. A row that cannot open changes nothing.
 * @experimental
 */
export function treeToggle<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  expanded: readonly string[],
  id: string,
): readonly string[] {
  if (collection.expandableOf.get(id) !== true) {
    return expanded;
  }
  return expanded.includes(id)
    ? treeCollapse(collection, expanded, id)
    : treeExpand(collection, expanded, id);
}

/**
 * What a tree window is computed from. The row size is a number or a per-row estimate,
 * which is what `listWindow` takes: the size cache belongs to the virtual list that
 * measured it.
 * @experimental
 */
export interface TreeWindowInput {
  /** The scroller's position, in pixels. */
  readonly scroll: number;
  /** The viewport's height, in pixels. */
  readonly viewport: number;
  /** A row's height in pixels, fixed or per row index. */
  readonly size: number | ((index: number) => number);
  /** Extra rows each side; defaults to the list window's {@link DEFAULT_OVERSCAN}. */
  readonly overscan?: number;
}

/**
 * The slice of rows to render for a scroll position, with the window that produced it.
 *
 * The arithmetic is `listWindow`'s, deliberately: a tree and a table in the same
 * viewport must agree on how many rows that viewport holds, and a second copy of the
 * sum is how they stop agreeing. Rejected alternative: advancing rows by depth here.
 * @experimental
 */
export function treeWindow<Node extends TreeNode<Node> = TreeData>(
  rows: readonly TreeCollectionRow<Node>[],
  input: TreeWindowInput,
): { readonly window: ListWindow; readonly rows: readonly TreeCollectionRow<Node>[] } {
  const window = listWindow({
    count: rows.length,
    scroll: input.scroll,
    viewport: input.viewport,
    size: input.size,
    overscan: input.overscan ?? DEFAULT_OVERSCAN,
  });
  return { window, rows: rows.slice(window.start, window.end) };
}

/**
 * The structural moves a tree owes: one row at a time, or straight to a relative.
 * "next" and "previous" walk the drawn rows, which is how a tree crosses a sibling
 * boundary without knowing about siblings at all.
 * @experimental
 */
export type TreeMove =
  | "next"
  | "previous"
  | "first"
  | "last"
  | "parent"
  | "first-child"
  | "next-sibling"
  | "previous-sibling";

/** The row an id is drawn as, or undefined when the row is not drawn right now. */
function drawnRow<Node extends TreeNode<Node>>(
  rows: readonly TreeCollectionRow<Node>[],
  id: string | null,
): TreeCollectionRow<Node> | undefined {
  if (id === null) {
    return undefined;
  }
  return rows.find((row) => row.id === id);
}

/** The first enabled row from a starting point in one direction. */
function enabledFrom<Node extends TreeNode<Node>>(
  rows: readonly TreeCollectionRow<Node>[],
  from: number,
  direction: 1 | -1,
): TreeCollectionRow<Node> | undefined {
  for (let index = from; index >= 0 && index < rows.length; index += direction) {
    const row = rows[index];
    if (row !== undefined && !row.disabled) {
      return row;
    }
  }
  return undefined;
}

/**
 * The id a move lands on, or `null` when there is nowhere to go.
 *
 * Moves skip disabled rows, because a disabled row is announced but cannot take focus:
 * landing the cursor on one would leave `aria-activedescendant` naming a row the
 * reader cannot operate. "next" and "previous" clamp at the ends, so pressing Down on
 * the last row keeps the cursor where it is rather than clearing it (rejected
 * alternative: returning `null` at the end, which a caller reads as "no focus" and a
 * screen reader reads as "the tree lost its cursor").
 * @experimental
 */
export function treeMove<Node extends TreeNode<Node>>(
  rows: readonly TreeCollectionRow<Node>[],
  from: string | null,
  move: TreeMove,
): string | null {
  const current = drawnRow(rows, from);
  if (move === "first" || move === "last") {
    return (
      (move === "first" ? enabledFrom(rows, 0, 1) : enabledFrom(rows, rows.length - 1, -1))?.id ??
      null
    );
  }
  if (current === undefined) {
    // No cursor yet, or the row it named is collapsed under it: a step starts at the
    // near end, which is what reopening a list does. A structural move has no answer
    // without a row to be relative to, so it says so instead of inventing one.
    if (move !== "next" && move !== "previous") {
      return null;
    }
    return (move === "previous" ? enabledFrom(rows, rows.length - 1, -1) : enabledFrom(rows, 0, 1))
      ?.id ?? null;
  }
  const at = current.index;
  switch (move) {
    case "next": {
      const row = enabledFrom(rows, at + 1, 1);
      return row?.id ?? (current.disabled ? null : current.id);
    }
    case "previous": {
      const row = enabledFrom(rows, at - 1, -1);
      return row?.id ?? (current.disabled ? null : current.id);
    }
    case "parent": {
      const parent = drawnRow(rows, current.parentId);
      return parent !== undefined && !parent.disabled ? parent.id : null;
    }
    case "first-child": {
      for (let index = at + 1; index < rows.length; index += 1) {
        const row = rows[index];
        if (row === undefined || row.depth <= current.depth) {
          break;
        }
        if (row.depth === current.depth + 1 && !row.disabled) {
          return row.id;
        }
      }
      return null;
    }
    case "next-sibling": {
      for (let index = at + 1; index < rows.length; index += 1) {
        const row = rows[index];
        if (row === undefined || row.depth < current.depth) {
          return null;
        }
        if (row.depth === current.depth && !row.disabled) {
          return row.id;
        }
      }
      return null;
    }
    case "previous-sibling": {
      for (let index = at - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (row === undefined || row.depth < current.depth) {
          return null;
        }
        if (row.depth === current.depth && !row.disabled) {
          return row.id;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * What a key asks a tree to do: move the cursor, open or close the row it is on, or
 * activate it. A tree's Left and Right are not a flat list's: Right opens a closed
 * branch and then enters it, and Left closes an open one and then climbs out, so the
 * two decisions have to be answered together rather than as one step.
 * @experimental
 */
export type TreeIntent =
  | { readonly kind: "focus"; readonly id: string }
  | { readonly kind: "expand"; readonly id: string }
  | { readonly kind: "collapse"; readonly id: string }
  | { readonly kind: "activate" };

/**
 * The intent behind a key, or `null` for a key the tree has no opinion about — Escape,
 * Tab, a letter for type-ahead, a shortcut. `null` is what lets the caller leave the
 * key un-handled instead of calling preventDefault on a browser shortcut.
 *
 * The key is a string, not an event, for the reason keyboard.ts gives: a decision that
 * takes an event is a decision a test cannot make in node. Modifier chords are the
 * caller's before this function sees them, exactly as `listIntent`'s Alt note says.
 * @experimental
 */
export function treeIntent<Node extends TreeNode<Node>>(
  rows: readonly TreeCollectionRow<Node>[],
  from: string | null,
  key: string,
): TreeIntent | null {
  const current = drawnRow(rows, from);
  switch (key) {
    case "ArrowDown":
      return focusOn(treeMove(rows, from, "next"));
    case "ArrowUp":
      return focusOn(treeMove(rows, from, "previous"));
    case "Home":
      return focusOn(treeMove(rows, from, "first"));
    case "End":
      return focusOn(treeMove(rows, from, "last"));
    case "ArrowRight": {
      if (current === undefined || !current.expandable) {
        return null;
      }
      if (!current.expanded) {
        return { kind: "expand", id: current.id };
      }
      return focusOn(treeMove(rows, from, "first-child"));
    }
    case "ArrowLeft": {
      if (current === undefined) {
        return null;
      }
      if (current.expanded) {
        return { kind: "collapse", id: current.id };
      }
      return focusOn(treeMove(rows, from, "parent"));
    }
    case "Enter":
    case " ":
    case "Spacebar":
      return { kind: "activate" };
    default:
      return null;
  }
}

/** A move as an intent, or nothing when the move found nowhere to land. */
function focusOn(id: string | null): TreeIntent | null {
  return id === null ? null : { kind: "focus", id };
}
