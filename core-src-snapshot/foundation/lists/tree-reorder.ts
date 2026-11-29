// Structural tree reordering. The collection answers ancestry and depth; these
// functions answer whether one move is legal and produce the next immutable
// nested data shape without owning the host's data store.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { treeCollection } from "./tree-collection";
import type { TreeCollection, TreeNode } from "./tree-collection";

/** Where one node lands relative to another. */
export type TreeDropPosition = "before" | "after" | "inside";

/** A requested hierarchical move. */
export interface TreeMoveRequest {
  /** The node being moved. */
  readonly id: string;
  /** The node the pointer or keyboard is over. */
  readonly targetId: string;
  /** Whether the node lands before, after or inside the target. */
  readonly position: TreeDropPosition;
}

/** Why a tree move is invalid. */
export type TreeMoveRejection =
  | "missing-node"
  | "missing-target"
  | "same-node"
  | "descendant-target"
  | "leaf-target"
  | "max-depth";

/** Validation answer for a tree move. */
export type TreeMoveValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: TreeMoveRejection };

/** Constraints beyond tree shape. */
export interface TreeMoveConstraint {
  /** Deepest `aria-level` the moved subtree may occupy. */
  readonly maxDepth?: number;
  /** Whether an expandable target may receive children. Defaults to true. */
  readonly allowInside?: boolean;
}

function isDescendant<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  ancestor: string,
  id: string,
): boolean {
  for (let up = collection.parentOf.get(id) ?? null; up !== null; up = collection.parentOf.get(up) ?? null) {
    if (up === ancestor) return true;
  }
  return false;
}

function subtreeHeight<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  id: string,
): number {
  const children = collection.childrenOf.get(id) ?? [];
  if (children.length === 0) return 1;
  return 1 + Math.max(...children.map((child) => subtreeHeight(collection, child.id)));
}

/**
 * Whether one move preserves tree shape. Moving into a node that does not
 * declare children is rejected by default because that would silently turn a
 * leaf into a branch; hosts with different semantics can encode them in the
 * data or a behavior-level drop policy before calling the move.
 */
export function validateTreeMove<Node extends TreeNode<Node>>(
  collection: TreeCollection<Node>,
  request: TreeMoveRequest,
  constraint: TreeMoveConstraint = {},
): TreeMoveValidation {
  if (!collection.nodeOf.has(request.id)) return { ok: false, reason: "missing-node" };
  if (!collection.nodeOf.has(request.targetId)) return { ok: false, reason: "missing-target" };
  if (request.id === request.targetId) return { ok: false, reason: "same-node" };
  if (isDescendant(collection, request.id, request.targetId)) {
    return { ok: false, reason: "descendant-target" };
  }
  const target = collection.nodeOf.get(request.targetId);
  if (request.position === "inside" && (constraint.allowInside === false || target?.children === undefined)) {
    return { ok: false, reason: "leaf-target" };
  }
  if (constraint.maxDepth !== undefined) {
    const targetDepth = collection.depthOf.get(request.targetId) ?? 1;
    const landedDepth = request.position === "inside" ? targetDepth + 1 : targetDepth;
    if (landedDepth + subtreeHeight(collection, request.id) - 1 > constraint.maxDepth) {
      return { ok: false, reason: "max-depth" };
    }
  }
  return { ok: true };
}

function replaceChildren<Node extends TreeNode<Node>>(node: Node, children: readonly Node[]): Node {
  return { ...node, children } as Node;
}

function removeNode<Node extends TreeNode<Node>>(
  list: readonly Node[],
  id: string,
): { readonly list: readonly Node[]; readonly node?: Node } {
  for (let index = 0; index < list.length; index += 1) {
    const node = list[index];
    if (node === undefined) continue;
    if (node.id === id) {
      return { list: [...list.slice(0, index), ...list.slice(index + 1)], node };
    }
    if (node.children !== undefined) {
      const removed = removeNode(node.children, id);
      if (removed.node !== undefined) {
        const copy = [...list];
        copy[index] = replaceChildren(node, removed.list);
        return { list: copy, node: removed.node };
      }
    }
  }
  return { list };
}

function insertNode<Node extends TreeNode<Node>>(
  list: readonly Node[],
  node: Node,
  targetId: string,
  position: TreeDropPosition,
): { readonly list: readonly Node[]; readonly inserted: boolean } {
  for (let index = 0; index < list.length; index += 1) {
    const target = list[index];
    if (target === undefined) continue;
    if (target.id === targetId) {
      if (position === "inside") {
        const children = target.children ?? [];
        const copy = [...list];
        copy[index] = replaceChildren(target, [...children, node]);
        return { list: copy, inserted: true };
      }
      const at = position === "before" ? index : index + 1;
      return { list: [...list.slice(0, at), node, ...list.slice(at)], inserted: true };
    }
    if (target.children !== undefined) {
      const inserted = insertNode(target.children, node, targetId, position);
      if (inserted.inserted) {
        const copy = [...list];
        copy[index] = replaceChildren(target, inserted.list);
        return { list: copy, inserted: true };
      }
    }
  }
  return { list, inserted: false };
}

/**
 * Immutably moves one node. Invalid requests return the original array by
 * reference, so callers can compare identity instead of diffing their tree.
 * Only ancestors whose child arrays changed are copied; the moved node object
 * itself keeps identity.
 */
export function moveTreeNode<Node extends TreeNode<Node>>(
  items: readonly Node[],
  request: TreeMoveRequest,
  constraint: TreeMoveConstraint = {},
): readonly Node[] {
  const collection = treeCollection(items);
  if (!validateTreeMove(collection, request, constraint).ok) return items;
  const removed = removeNode(items, request.id);
  if (removed.node === undefined) return items;
  const inserted = insertNode(removed.list, removed.node, request.targetId, request.position);
  return inserted.inserted ? inserted.list : items;
}
