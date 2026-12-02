// A drop result applied to app data by key. Move is idempotent: the ids leave wherever they
// are and land before `to.before`, so applying it twice gives the same data. Copy inserts the
// app's copies. Swap exchanges two keys, so applying it twice swaps back. Link changes no order.
//
// @experimental — may change in any minor release.

import type { DropResult, Operation } from "./state";

/** `copy` is required exactly when the result type admits "copy". */
export type ApplyOptions<T, Op extends Operation> = { readonly key: (item: T) => string } & ("copy" extends Op
  ? { readonly copy: (item: T) => T }
  : { readonly copy?: never });

/** A missing `before` key falls back to the end. Link returns a copy of `items`. */
export function applyListDrop<T, R extends DropResult>(
  items: readonly T[],
  result: R,
  options: ApplyOptions<T, R["operation"]>,
): T[] {
  const { key } = options;
  switch (result.operation) {
    case "move": {
      const moving = new Set(result.ids);
      const byKey = new Map(items.map((item) => [key(item), item]));
      const carried = result.ids.flatMap((id) => (byKey.has(id) ? [byKey.get(id) as T] : []));
      const rest = items.filter((item) => !moving.has(key(item)));
      return insertBefore(rest, carried, result.to.before, key);
    }
    case "copy": {
      const byKey = new Map(items.map((item) => [key(item), item]));
      const copy = (options as { readonly copy: (item: T) => T }).copy;
      const copies = result.ids.flatMap((id) => (byKey.has(id) ? [copy(byKey.get(id) as T)] : []));
      return insertBefore(items, copies, result.to.before, key);
    }
    case "swap":
      return swapKeys(items, result.ids[0], result.with, key);
    case "link":
      return items.slice();
  }
}

/** Column id -> items. Untouched columns keep their reference. */
export function applyBoardDrop<T, K extends string, R extends DropResult>(
  columns: Readonly<Record<K, readonly T[]>>,
  result: R,
  options: ApplyOptions<T, R["operation"]>,
): Record<K, T[]> {
  const { key } = options;
  const next = { ...columns } as Record<K, T[]>;
  const has = (id: string | null): id is K => id !== null && Object.prototype.hasOwnProperty.call(columns, id);
  switch (result.operation) {
    case "move":
    case "copy": {
      const target = result.to.parentId;
      if (!has(target)) return next;
      const touched = new Set<K>([target]);
      for (const from of result.from) if (has(from.parentId)) touched.add(from.parentId);
      const byKey = new Map<string, T>();
      for (const column of touched) for (const item of columns[column]) byKey.set(key(item), item);
      const found = result.ids.flatMap((id) => (byKey.has(id) ? [byKey.get(id) as T] : []));
      if (result.operation === "copy") {
        const copy = (options as { readonly copy: (item: T) => T }).copy;
        next[target] = insertBefore(columns[target], found.map(copy), result.to.before, key);
        return next;
      }
      const moving = new Set(result.ids);
      for (const column of touched) next[column] = columns[column].filter((item) => !moving.has(key(item)));
      next[target] = insertBefore(next[target], found, result.to.before, key);
      return next;
    }
    case "swap": {
      const a = result.ids[0];
      const b = result.with;
      const columnOf = (id: string): K | undefined =>
        (Object.keys(columns) as K[]).find((column) => columns[column].some((item) => key(item) === id));
      const first = columnOf(a);
      const second = columnOf(b);
      if (first === undefined || second === undefined) return next;
      if (first === second) {
        next[first] = swapKeys(columns[first], a, b, key);
        return next;
      }
      const itemA = columns[first].find((item) => key(item) === a) as T;
      const itemB = columns[second].find((item) => key(item) === b) as T;
      next[first] = columns[first].map((item) => (key(item) === a ? itemB : item));
      next[second] = columns[second].map((item) => (key(item) === b ? itemA : item));
      return next;
    }
    case "link":
      return next;
  }
}

/** Flat node array, sibling order = array order; descendants follow through parentOf. Copy returns a whole subtree, root first. */
export type TreeApplyOptions<N, Op extends Operation> = {
  readonly key: (node: N) => string;
  readonly parentOf: (node: N) => string | null;
  readonly withParent: (node: N, parentId: string | null) => N;
} & ("copy" extends Op ? { readonly copy: (node: N) => N[] } : { readonly copy?: never });

/**
 * Moves and copies re-parent the ids under `to.parentId` before `to.before`; their
 * descendants follow through `parentOf`. A drop that would put a node inside its own
 * subtree, or swap a node with its ancestor, returns the nodes unchanged.
 */
export function applyTreeDrop<N, R extends DropResult>(
  nodes: readonly N[],
  result: R,
  options: TreeApplyOptions<N, R["operation"]>,
): N[] {
  const { key, parentOf, withParent } = options;
  const parentById = new Map(nodes.map((node) => [key(node), parentOf(node)]));
  const within = (id: string | null, ancestor: string): boolean => {
    for (let at = id; at !== null && at !== undefined; at = parentById.get(at) ?? null) {
      if (at === ancestor) return true;
    }
    return false;
  };
  switch (result.operation) {
    case "move": {
      const parentId = result.to.parentId;
      if (result.ids.some((id) => within(parentId, id))) return nodes.slice();
      const moving = new Set(result.ids);
      const byKey = new Map(nodes.map((node) => [key(node), node]));
      const moved = result.ids.flatMap((id) => (byKey.has(id) ? [withParent(byKey.get(id) as N, parentId)] : []));
      const rest = nodes.filter((node) => !moving.has(key(node)));
      return insertBefore(rest, moved, result.to.before, key);
    }
    case "copy": {
      const byKey = new Map(nodes.map((node) => [key(node), node]));
      const copy = (options as { readonly copy: (node: N) => N[] }).copy;
      const copies = result.ids.flatMap((id) => {
        const node = byKey.get(id);
        if (node === undefined) return [];
        const [root, ...rest] = copy(node);
        return root === undefined ? [] : [withParent(root, result.to.parentId), ...rest];
      });
      return insertBefore(nodes, copies, result.to.before, key);
    }
    case "swap": {
      const a = result.ids[0];
      const b = result.with;
      if (!parentById.has(a) || !parentById.has(b) || within(a, b) || within(b, a)) return nodes.slice();
      const parentA = parentById.get(a) ?? null;
      const parentB = parentById.get(b) ?? null;
      const byKey = new Map(nodes.map((node) => [key(node), node]));
      const nodeA = withParent(byKey.get(a) as N, parentB);
      const nodeB = withParent(byKey.get(b) as N, parentA);
      return nodes.map((node) => (key(node) === a ? nodeB : key(node) === b ? nodeA : node));
    }
    case "link":
      return nodes.slice();
  }
}

/** `inserted` placed before the item keyed `before`, or at the end when it is null or absent. */
function insertBefore<T>(items: readonly T[], inserted: readonly T[], before: string | null, key: (item: T) => string): T[] {
  const at = before === null ? -1 : items.findIndex((item) => key(item) === before);
  return at < 0 ? [...items, ...inserted] : [...items.slice(0, at), ...inserted, ...items.slice(at)];
}

function swapKeys<T>(items: readonly T[], a: string, b: string, key: (item: T) => string): T[] {
  const i = items.findIndex((item) => key(item) === a);
  const j = items.findIndex((item) => key(item) === b);
  const next = items.slice();
  if (i < 0 || j < 0) return next;
  next[i] = items[j] as T;
  next[j] = items[i] as T;
  return next;
}
