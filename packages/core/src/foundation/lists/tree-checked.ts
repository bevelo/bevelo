// Tri-state checkboxes over a tree: checking a branch checks everything under it, a
// branch whose checkable leaves are only partly checked reads "mixed", and the value
// a host stores is the checked leaves — not the checked nodes. That last decision is
// the whole file.
//
// A value that listed branches as well as leaves would have two answers for the same
// tree (the branch it names, and the leaves under it), and the two drift apart the
// moment a child loads or a host edits the tree from somewhere else. Deriving the
// branches from the leaves makes "mixed" a statement about the data rather than a
// flag someone remembered to clear, and it makes the awkward press — unchecking one
// child of a checked parent — correct by construction: the leaf leaves, the parent
// counts again, and the parent above it counts the parent. Rejected alternative:
// several strategies for what the checked value lists; a host that wants another one
// filters `treeChecked` instead, because the tri-state answer is the same map for all
// of them.
//
// A leaf is "checkable" when it is not disabled, and disabled is inherited, so
// disabling a branch disables its subtree. An uncheckable leaf is not part of the
// fraction at all: a branch with one checked leaf and one disabled leaf is checked,
// not mixed, because a mixed state a reader cannot resolve by pressing is a bug they
// cannot report usefully. Rejected alternative: counting a refused leaf as unchecked,
// which leaves the branch permanently mixed.
//
// Internal module: not a public subpath.

import type { TreeCollection, TreeNode } from "./tree-collection";

/**
 * A node's checkbox. `"mixed"` is not a third value the host stores — it is what the
 * tree computes when only some of a branch's checkable leaves are checked, and the
 * value it stands for is "partly".
 */
export type TreeCheck = true | false | "mixed";

/**
 * How to decide which nodes can be checked. The default is the collection's inherited
 * disabled flag.
 */
export interface TreeCheckOptions {
  /** Whether a leaf can be checked. Asked about leaves only; inherited disabling is in
   * {@link TreeCollection.disabledOf}. */
  readonly checkable?: (id: string) => boolean;
  /** Whether a leaf counts toward its branches' checked fraction, and reads as checked
   * when the value lists it. Defaults to `checkable`; a tree that shows a branch with a
   * refused leaf as mixed counts every leaf. */
  readonly counted?: (id: string) => boolean;
}

/** A predicate for the leaves the caller may change, defaulting to "not disabled". */
function checkableOf<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  options: TreeCheckOptions,
): (id: string) => boolean {
  return options.checkable ?? ((id: string) => collection.disabledOf.get(id) !== true);
}

function countedOf<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  options: TreeCheckOptions,
): (id: string) => boolean {
  return options.counted ?? checkableOf(collection, options);
}

/** Whether a node has no children: a leaf, or a branch whose children have not loaded. */
function isLeaf<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  id: string,
): boolean {
  return (collection.childrenOf.get(id)?.length ?? 0) === 0;
}

/**
 * The leaves standing for a node. A branch with no children under it stands for
 * itself, so a folder whose contents have not loaded can still be checked and passes
 * its check on once they arrive.
 */
function leavesUnder<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  id: string,
): string[] {
  const children = collection.childrenOf.get(id) ?? [];
  if (children.length === 0) {
    return [id];
  }
  const leaves: string[] = [];
  for (const child of children) {
    leaves.push(...leavesUnder(collection, child.id));
  }
  return leaves;
}

/**
 * The checked leaves a value stands for. An id the tree does not have is ignored, and
 * a branch id is read as everything under it — which is what keeps a value written
 * before the branch's children loaded readable after they do.
 */
function checkedLeaves<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  value: readonly string[],
  checkable: (id: string) => boolean,
): Set<string> {
  const leaves = new Set<string>();
  for (const id of value) {
    if (!collection.nodeOf.has(id)) {
      continue;
    }
    for (const leaf of leavesUnder(collection, id)) {
      if (checkable(leaf)) {
        leaves.add(leaf);
      }
    }
  }
  return leaves;
}

/**
 * Every node's checkbox for a value, from one pass over the tree.
 *
 * The map has an entry for every node, `false` included. A map that only carried the
 * checked and mixed nodes would be smaller and would make every binding write
 * `get(id) ?? false`, which is the same number of characters as the entry and one
 * forgetful call site away from a checkbox that reads mixed as unchecked.
 */
export function treeChecked<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  value: readonly string[],
  options: TreeCheckOptions = {},
): ReadonlyMap<string, TreeCheck> {
  const counted = countedOf(collection, options);
  const leaves = checkedLeaves(collection, value, counted);
  const states = new Map<string, TreeCheck>();
  // Post order: every branch adds up its children's checkable leaves, so each node is
  // visited once however wide the tree is.
  const count = (node: Node): { readonly total: number; readonly checked: number } => {
    const children = collection.childrenOf.get(node.id) ?? [];
    if (children.length === 0) {
      const usable = counted(node.id) ? 1 : 0;
      const checked = usable === 1 && leaves.has(node.id) ? 1 : 0;
      states.set(node.id, checked === 1);
      return { total: usable, checked };
    }
    let total = 0;
    let checked = 0;
    for (const child of children) {
      const below = count(child);
      total += below.total;
      checked += below.checked;
    }
    states.set(node.id, total === 0 || checked === 0 ? false : checked === total ? true : "mixed");
    return { total, checked };
  };
  for (const root of collection.roots) {
    count(root);
  }
  return states;
}

/**
 * The value after a press on one node's checkbox: checking every checkable leaf under
 * it, or — when they are all already checked — unchecking them.
 *
 * "All already checked" rather than "the node reads checked", so a mixed branch's
 * press completes it instead of clearing it: the first press on a half-checked folder
 * is the reader asking for the rest of it. A node with no checkable leaf under it
 * changes nothing and comes back as the same array, by reference, so a host comparing
 * a report to the value it passed sees no change.
 *
 * The result lists leaf ids in tree order, not in the order they were checked: two
 * presses that reach the same set return the same array, which is what lets a host
 * compare values and a server store one answer.
 */
export function treeToggleChecked<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  value: readonly string[],
  id: string,
  options: TreeCheckOptions = {},
): readonly string[] {
  if (!collection.nodeOf.has(id)) {
    return value;
  }
  const checkable = checkableOf(collection, options);
  const leaves = checkedLeaves(collection, value, countedOf(collection, options));
  const affected = leavesUnder(collection, id).filter(checkable);
  if (affected.length === 0) {
    return value;
  }
  const check = !affected.every((leaf) => leaves.has(leaf));
  for (const leaf of affected) {
    if (check) {
      leaves.add(leaf);
    } else {
      leaves.delete(leaf);
    }
  }
  const next: string[] = [];
  for (const node of collection.nodes) {
    if (isLeaf(collection, node.id) && leaves.has(node.id)) {
      next.push(node.id);
    }
  }
  return next;
}
