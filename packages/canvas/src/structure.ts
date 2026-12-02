// Containment: groups and frames.
//
// The engine draws a flat list. Containment is a host fact the tool layer reads through two
// policies: the field that holds an element's parent id (`parentField`), and whether an element is a
// container (`ElementTraits.container`). There are two kinds:
//
// - A **group** is a selection unit with no box of its own. Its bounds are the union of its
//   members' bounds, derived on read like a connector's, and a geometry write to it is dropped.
//   Pressing a member selects the outermost group around it; Ctrl/Cmd+press selects the member.
//   A group is never hit itself, so empty space inside its box stays empty space.
// - A **frame** is an element with its own box that other elements sit in. Pressing a member
//   selects the member; dragging the frame moves its members with it; resizing it resizes only the
//   frame. An element dropped with its centre inside a frame joins it, and one dragged out leaves.
//
// Members are found by scanning the document once and indexing parent ids. The index is rebuilt
// lazily after any change, because a change event does not say which field changed.
//
// @experimental — the containment model is new; may change in any minor release.

import { intersectRects } from "@bevelo/core";
import type { Rect } from "@bevelo/core";
import { isGeometryField } from "./fields";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

/** What kind of container an element is, if any. */
export type ContainerKind = "group" | "frame";

/** A box covering every element a document can hold. */
const WHOLE: Rect = {
  x: -Number.MAX_VALUE,
  y: -Number.MAX_VALUE,
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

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

function union(boxes: readonly Rect[]): Rect | undefined {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    if (!(box.width > 0 && box.height > 0)) continue;
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  if (!Number.isFinite(left) || !Number.isFinite(right)) return undefined;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Creates the containment index over a document, and the group-deriving view of it. */
export function createStructure<T extends CanvasElement>(options: StructureOptions<T>): StructureView<T> {
  const { document: inner, parentField } = options;
  const listeners = new Set<(change: CanvasChange) => void>();
  let stale = true;
  let parents = new Map<string, string>();
  let children = new Map<string, string[]>();
  let kinds = new Map<string, ContainerKind>();
  let orders = new Map<string, string>();
  const boundsCache = new Map<string, Rect | undefined>();
  let destroyed = false;

  const rebuild = (): void => {
    if (!stale) return;
    stale = false;
    parents = new Map();
    children = new Map();
    kinds = new Map();
    orders = new Map();
    boundsCache.clear();
    if (parentField === undefined) return;
    const all = inner.list(WHOLE);
    const ids = new Set(all.map((element) => element.id));
    for (const element of all) {
      orders.set(element.id, element.order);
      const kind = options.containerOf(element);
      if (kind !== undefined) kinds.set(element.id, kind);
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
    for (const id of [...parents.keys()]) {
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
    const resolved = union(boxes);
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
    for (const listener of [...listeners]) listener(change);
  };

  const unsubscribe = inner.subscribe((change) => {
    if (destroyed) return;
    if (parentField === undefined) {
      emit(change);
      return;
    }
    // Before the check: the groups that contained a changed element are the ones whose box moved.
    const before = new Set<string>();
    for (const id of change.ids) {
      let cursor = parents.get(id);
      while (cursor !== undefined) {
        before.add(cursor);
        cursor = parents.get(cursor);
      }
    }
    let topologyChanged = stale || change.kind !== "change";
    if (!topologyChanged) {
      for (const id of change.ids) {
        const element = inner.get(id);
        if (element === undefined) {
          topologyChanged = true;
          break;
        }
        if (options.containerOf(element) !== kinds.get(id) || element.order !== orders.get(id)) {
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
      for (const id of change.ids) {
        let cursor = parents.get(id);
        while (cursor !== undefined) {
          before.add(cursor);
          cursor = parents.get(cursor);
        }
      }
    } else {
      for (const id of change.ids) boundsCache.delete(id);
      for (const groupId of before) boundsCache.delete(groupId);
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
      const found = inner.list(rect).map(view);
      if (parentField === undefined) return found;
      rebuild();
      const seen = new Set(found.map((element) => element.id));
      let added = false;
      for (const [id, kind] of kinds) {
        if (kind !== "group" || seen.has(id)) continue;
        const element = inner.get(id);
        if (element === undefined) continue;
        const next = view(element);
        if (intersectRects(next.bounds, rect) !== undefined) {
          found.push(next);
          added = true;
        }
      }
      if (!added) return found;
      return found.sort((left, right) => (left.order < right.order ? -1 : left.order > right.order ? 1 : 0));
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
