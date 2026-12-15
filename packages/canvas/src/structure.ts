// Groups and frames containment index with incremental leaf updates.
// @experimental — may change in any minor release.

import { notifyListeners } from "@bevelo/runtime/store";
import type { Rect } from "./surface";
import { isGeometryField } from "./fields";
import { WHOLE, rectsIntersect, unionBoxes } from "./geometry";
import { compareOrder } from "./order";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

/** What kind of container an element is, if any. */
export type ContainerKind = "group" | "frame";

/** Read-only containment queries, by id. */
export interface CanvasStructure {
  /** The parent id an element names, when that parent exists. */
  parentOf(id: string): string | undefined;
  /** Direct members, ascending by order. */
  childrenOf(id: string): readonly string[];
  /** Every member at any depth, parents before their members. */
  descendantsOf(id: string): readonly string[];
  /** The container kind of an element, or `undefined`. */
  containerOf(id: string): ContainerKind | undefined;
  /** What a press on `id` selects: the outermost group around it, or the element itself. */
  selectionRoot(id: string): string;
  /** Whether containment is enabled (the host gave a parent field). */
  readonly enabled: boolean;
  /** The host's parent field, when enabled. */
  readonly parentField: string | undefined;
}

/** What {@link createStructure} takes. */
export interface StructureOptions<T extends CanvasElement> {
  readonly document: CanvasEditableDocument<T>;
  /** The element field holding the parent id. Without one, nothing is contained in anything. */
  readonly parentField?: string | undefined;
  /** The host's answer to "is this a group or a frame". */
  readonly containerOf: (element: T) => ContainerKind | undefined;
}

/** A structure index and a document view in which groups' bounds are derived from their members. */
export interface StructureView<T extends CanvasElement> {
  readonly structure: CanvasStructure;
  readonly document: CanvasEditableDocument<T>;
  destroy(): void;
}

/** Creates the containment index over a document, and the group-deriving view of it. */
export function createStructure<T extends CanvasElement>(options: StructureOptions<T>): StructureView<T> {
  const { document: inner, parentField } = options;
  const listeners = new Set<(change: CanvasChange) => void>();
  let stale = true;
  let parents = new Map<string, string>();
  let children = new Map<string, string[]>();
  let kinds = new Map<string, ContainerKind>();
  let groupIds = new Set<string>();
  let orders = new Map<string, string>();
  const boundsCache = new Map<string, Rect | undefined>();
  let destroyed = false;

  const rebuild = (): void => {
    if (!stale) return;
    stale = false;
    parents = new Map();
    children = new Map();
    kinds = new Map();
    groupIds = new Set();
    orders = new Map();
    boundsCache.clear();
    if (parentField === undefined) return;
    const all = inner.list(WHOLE);
    const ids = new Set(all.map((element) => element.id));
    for (const element of all) {
      orders.set(element.id, element.order);
      const kind = options.containerOf(element);
      if (kind !== undefined) {
        kinds.set(element.id, kind);
        if (kind === "group") groupIds.add(element.id);
      }
    }
    for (const element of all) {
      const parent = (element as unknown as Record<string, unknown>)[parentField];
      // A parent that is missing or is not a container is no parent: the element is top level.
      if (typeof parent !== "string" || parent === element.id || !ids.has(parent) || !kinds.has(parent)) continue;
      parents.set(element.id, parent);
      const list = children.get(parent) ?? [];
      list.push(element.id);
      children.set(parent, list);
    }
    // A parent cycle would make "outermost" and "every descendant" undefined. The edge that closes
    // a cycle is dropped, so the element whose parent closed it is treated as top level.
    for (const id of Array.from(parents.keys())) {
      const seen = new Set<string>([id]);
      let cursor = parents.get(id);
      while (cursor !== undefined) {
        if (seen.has(cursor)) {
          const parent = parents.get(id)!;
          parents.delete(id);
          children.set(parent, (children.get(parent) ?? []).filter((child) => child !== id));
          break;
        }
        seen.add(cursor);
        cursor = parents.get(cursor);
      }
    }
  };

  const structure: CanvasStructure = {
    enabled: parentField !== undefined,
    parentField,
    parentOf(id) {
      rebuild();
      return parents.get(id);
    },
    childrenOf(id) {
      rebuild();
      return children.get(id) ?? [];
    },
    descendantsOf(id) {
      rebuild();
      const out: string[] = [];
      const walk = (parent: string): void => {
        for (const child of children.get(parent) ?? []) {
          out.push(child);
          walk(child);
        }
      };
      walk(id);
      return out;
    },
    containerOf(id) {
      rebuild();
      return kinds.get(id);
    },
    selectionRoot(id) {
      rebuild();
      let root = id;
      let cursor = parents.get(id);
      while (cursor !== undefined) {
        if (kinds.get(cursor) === "group") root = cursor;
        cursor = parents.get(cursor);
      }
      return root;
    },
  };

  /** A group's bounds from its members, as the view below sees them. */
  const groupBounds = (id: string, depth = 0): Rect | undefined => {
    if (depth > 64) return undefined;
    if (boundsCache.has(id)) return boundsCache.get(id);
    const boxes: Rect[] = [];
    for (const child of children.get(id) ?? []) {
      if (kinds.get(child) === "group") {
        const nested = groupBounds(child, depth + 1);
        if (nested !== undefined) boxes.push(nested);
        continue;
      }
      const element = inner.get(child);
      if (element !== undefined) boxes.push(element.bounds);
    }
    const resolved = unionBoxes(boxes, true);
    boundsCache.set(id, resolved);
    return resolved;
  };

  const view = (element: T): T => {
    if (parentField === undefined) return element;
    rebuild();
    if (kinds.get(element.id) !== "group") return element;
    const box = groupBounds(element.id);
    return box === undefined ? element : ({ ...element, bounds: box } as T);
  };

  const emit = (change: CanvasChange): void => {
    if (change.ids.length === 0) return;
    notifyListeners(listeners, change);
  };

  const cmpByOrder = (aId: string, aOrder: string, bId: string, bOrder: string): number =>
    aOrder < bOrder ? -1 : aOrder > bOrder ? 1 : aId < bId ? -1 : aId > bId ? 1 : 0;

  const insertOrdered = (list: string[], id: string, order: string): void => {
    const len = list.length;
    if (len === 0) {
      list.push(id);
      return;
    }
    const lastId = list[len - 1]!;
    if (cmpByOrder(id, order, lastId, orders.get(lastId) ?? "") >= 0) {
      list.push(id);
      return;
    }
    let lo = 0;
    let hi = len - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const midId = list[mid]!;
      if (cmpByOrder(midId, orders.get(midId) ?? "", id, order) <= 0) lo = mid + 1;
      else hi = mid;
    }
    list.splice(lo, 0, id);
  };

  const tryIncrementalLeaf = (change: CanvasChange): boolean => {
    if (stale || parentField === undefined) return false;
    if (change.kind === "add") {
      for (const id of change.ids) {
        const element = inner.get(id);
        if (element === undefined || options.containerOf(element) !== undefined || kinds.has(id)) return false;
      }
      for (const id of change.ids) {
        const element = inner.get(id)!;
        orders.set(id, element.order);
        const rawParent = (element as unknown as Record<string, unknown>)[parentField];
        if (typeof rawParent === "string" && rawParent !== id && inner.has(rawParent) && kinds.has(rawParent)) {
          parents.set(id, rawParent);
          let list = children.get(rawParent);
          if (list === undefined) {
            list = [];
            children.set(rawParent, list);
          }
          insertOrdered(list, id, element.order);
        }
      }
      return true;
    }
    if (change.kind === "remove") {
      for (const id of change.ids) {
        if (kinds.has(id)) return false;
      }
      for (const id of change.ids) {
        orders.delete(id);
        boundsCache.delete(id);
        const oldParent = parents.get(id);
        if (oldParent !== undefined) {
          parents.delete(id);
          const list = children.get(oldParent);
          if (list !== undefined) {
            const idx = list.indexOf(id);
            if (idx !== -1) list.splice(idx, 1);
            if (list.length === 0) children.delete(oldParent);
          }
        }
      }
      return true;
    }
    return false;
  };

  const collectAncestors = (ids: readonly string[], out: Set<string>): void => {
    for (const id of ids) {
      let cursor = parents.get(id);
      while (cursor !== undefined) {
        out.add(cursor);
        cursor = parents.get(cursor);
      }
    }
  };

  const unsubscribe = inner.subscribe((change) => {
    if (destroyed) return;
    if (parentField === undefined) {
      emit(change);
      return;
    }
    const before = new Set<string>();
    collectAncestors(change.ids, before);
    if (tryIncrementalLeaf(change)) {
      collectAncestors(change.ids, before);
      for (const groupId of before) boundsCache.delete(groupId);
    } else {
      let topologyChanged = stale || change.kind !== "change";
      if (!topologyChanged) {
        for (const id of change.ids) {
          const element = inner.get(id);
          if (element === undefined || options.containerOf(element) !== kinds.get(id) || element.order !== orders.get(id)) {
            topologyChanged = true;
            break;
          }
          const rawParent = (element as unknown as Record<string, unknown>)[parentField];
          const nextParent =
            typeof rawParent === "string" && rawParent !== element.id && inner.has(rawParent) && kinds.has(rawParent)
              ? rawParent
              : undefined;
          if (nextParent !== parents.get(id)) {
            topologyChanged = true;
            break;
          }
        }
      }
      if (topologyChanged) {
        stale = true;
        rebuild();
        collectAncestors(change.ids, before);
      } else {
        for (const id of change.ids) boundsCache.delete(id);
        for (const groupId of before) boundsCache.delete(groupId);
      }
    }
    emit(change);
    const ids = new Set(change.ids);
    emit({
      kind: "change",
      ids: [...before].filter((id) => !ids.has(id) && kinds.get(id) === "group" && inner.has(id)),
    });
  });

  const document: CanvasEditableDocument<T> = {
    list(rect: Rect): readonly T[] {
      if (parentField === undefined) return inner.list(rect);
      const found = inner.list(rect).map(view);
      rebuild();
      if (groupIds.size === 0) return found;
      const seen = new Set<string>();
      for (let i = 0; i < found.length; i += 1) seen.add(found[i]!.id);
      let added = false;
      for (const id of groupIds) {
        if (seen.has(id)) continue;
        const element = inner.get(id);
        if (element === undefined) continue;
        const next = view(element);
        if (rectsIntersect(next.bounds, rect)) {
          found.push(next);
          added = true;
        }
      }
      if (!added) return found;
      return found.sort(compareOrder);
    },
    get(id: string): T | undefined {
      const element = inner.get(id);
      return element === undefined ? undefined : view(element);
    },
    has: (id) => inner.has(id),
    set(id: string, field: string, value: unknown): void {
      if (field === "bounds" || isGeometryField(field)) {
        rebuild();
        if (kinds.get(id) === "group") return;
      }
      inner.set(id, field, value);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    insert: (element) => inner.insert(element),
    delete: (id) => inner.delete(id),
  };

  return {
    structure,
    document,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      listeners.clear();
    },
  };
}

/** A structure with no containment: every element is top level. For contexts built without a session. */
export const NO_STRUCTURE: CanvasStructure = {
  enabled: false,
  parentField: undefined,
  parentOf: () => undefined,
  childrenOf: () => [],
  descendantsOf: () => [],
  containerOf: () => undefined,
  selectionRoot: (id) => id,
};
