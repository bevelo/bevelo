// The registry: which elements exist, what roles they play, and what their rects are.
//
// A registry rather than an array the host rebuilds every render, because "this element
// is draggable" is a DOM fact that outlives any one render, while a rect is a measurement
// that expires on scroll — or on the host moving the element, which a childList observer
// is what notices. The lists the registry answers with are in document order, the one
// order the DOM still writes down after a reorder the host never registered.
//
// This module never touches getBoundingClientRect. Every rect comes from one runtime
// RectCache per space, created on the first read: the cache owns the stale-measurement
// policy (it listens for scroll and resize), and a second measurement path here would be
// the duplicated invalidation policy the runtime package exists to delete.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { createRectCache } from "@ui-kit/runtime";
import type { Rect, RectCache } from "@ui-kit/runtime";
import type { DragSpace, DraggableNode, DroppableNode } from "./types";

/**
 * One id and the roles it plays.
 *
 * A sortable row is both a draggable and a droppable, and the id is the element's
 * identity — so the two roles share one entry instead of competing for the key. Rejected
 * alternative: two registries keyed by id, which forces a host to invent a second id for
 * the same element and leaves `rectOf` choosing between two answers for one box.
 */
interface Slot {
  /** The element the id names. Two *different* elements cannot claim one id. */
  readonly element: Element;
  draggable?: DraggableNode;
  droppable?: DroppableNode;
}

/** Creates a registry over one document. */
export function createDragSpace(document?: Document): DragSpace {
  const documentRef = document;
  /** Insertion order is registration order, for both lists at once. */
  const slots = new Map<string, Slot>();
  // The id-keyed answer, filled from the cache. It exists so a collision pass and the plan
  // that follows it answer from one snapshot: a scroll between the two reads would
  // otherwise move every row while the drag was still deciding which row it is over.
  /**
   * Rects already read, and the registry version each was measured under.
   *
   * The version is what makes a stale entry detectable without a scroll: an element that has
   * just mounted has no valid box yet, and a rect measured before the element set changed may
   * have been a pre-layout zero — the box jsdom always reports and a browser reports for an
   * element that is not rendered yet. Reading again after a registration is one measurement at
   * mount, against a rect that is wrong for the life of the page.
   */
  const rects = new Map<string, { rect: Rect; version: number }>();
  let registryVersion = 0;
  let draggableList: readonly DraggableNode[] = [];
  let droppableList: readonly DroppableNode[] = [];
  let cache: RectCache | null = null;
  let unsubscribeCache: (() => void) | null = null;
  let stopObservingDom: (() => void) | null = null;
  let disposed = false;

  const assertLive = (operation: string): void => {
    if (disposed) throw new Error("drag space: cannot " + operation + " after dispose");
  };

  const rebuild = (): void => {
    const draggables: DraggableNode[] = [];
    const droppables: DroppableNode[] = [];
    for (const slot of slots.values()) {
      if (slot.draggable !== undefined) draggables.push(slot.draggable);
      if (slot.droppable !== undefined) droppables.push(slot.droppable);
    }
    // Document order, not claim order: a host that reorders its list moves the
    // elements without unregistering them (React keeps the fibers, keys intact),
    // so the slot map's insertion order silently becomes last render's order —
    // and applySort would then permute a list that no longer exists. Sorting by
    // compareDocumentPosition asks the DOM, the one place the current order is
    // still written down. Disconnected elements report neither order bit and
    // keep their claim order, which is the only order knowable for them.
    const byDocumentOrder = (a: { readonly element: Element }, b: { readonly element: Element }): number => {
      const position = a.element.compareDocumentPosition(b.element);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    };
    draggableList = draggables.sort(byDocumentOrder);
    droppableList = droppables.sort(byDocumentOrder);
    registryVersion += 1;
  };

  /**
   * The cache and its one subscription, both created on first use: a space can be built
   * for a list that never renders, and installing scroll listeners for it would outlive
   * the reason they exist. Rejected alternative: one listener per read, which multiplies
   * with the number of nodes.
   */
  const ensureCache = (): RectCache => {
    if (cache !== null) return cache;
    const created = createRectCache(documentRef);
    cache = created;
    // The cache clears itself; the table above does not, so this is what keeps a drag from
    // planning against rects measured before a scroll.
    unsubscribeCache = created.onChange(() => {
      rects.clear();
    });
    return created;
  };

  /** The slot for an id, created on first claim; a second element under one id is a bug. */
  const slotFor = (id: string, element: Element): Slot => {
    const existing = slots.get(id);
    if (existing === undefined) {
      const created: Slot = { element };
      slots.set(id, created);
      return created;
    }
    if (existing.element !== element) {
      throw new Error(
        'drag space: id "' +
          id +
          '" is already claimed by another element; two elements cannot share an id, ' +
          "because rectOf(id) would have to choose one and the drag would collide against " +
          "the element the pointer did not see",
      );
    }
    return existing;
  };

  // A reorder is a childList mutation and nothing else: the host moves the
  // elements, no scroll fires, no registration changes, and every cached rect
  // and list order silently becomes last layout's. Observing the document's
  // child list is the only signal that arrives without the host asking for it —
  // attribute writes (the transforms a drag itself produces) are deliberately
  // not observed, or every frame of a drag would invalidate the measurements it
  // is dragging against. Installed eagerly rather than with the cache: a reorder
  // before the first measurement is exactly the case the order sort exists for.
  // The callback only clears and re-sorts; the next read measures lazily, so a
  // mutation burst costs one invalidation, not one layout read per node.
  // `document` here is the parameter, which shadows the global: the fallback has to
  // name globalThis explicitly or it reads the parameter's undefined and never installs.
  const dom: Document | undefined =
    documentRef ?? (globalThis.document as Document | undefined);
  const Observer = dom?.defaultView?.MutationObserver;
  if (dom !== undefined && Observer !== undefined) {
    const observer = new Observer(() => {
      rects.clear();
      cache?.invalidate();
      rebuild();
    });
    observer.observe(dom.documentElement, { childList: true, subtree: true });
    stopObservingDom = () => observer.disconnect();
  }

  return {
    registerDraggable(node: DraggableNode): () => void {
      assertLive("register a draggable");
      slotFor(node.id, node.element).draggable = node;
      rebuild();
      return () => unregister(node.id, node, "draggable");
    },

    registerDroppable(node: DroppableNode): () => void {
      assertLive("register a droppable");
      slotFor(node.id, node.element).droppable = node;
      rebuild();
      return () => unregister(node.id, node, "droppable");
    },

    draggables(): readonly DraggableNode[] {
      return draggableList;
    },

    hasDraggable(id: string): boolean {
      return slots.get(id)?.draggable !== undefined;
    },

    droppables(): readonly DroppableNode[] {
      return droppableList;
    },

    cache(): RectCache {
      // The same lazily created cache the reads go through, exposed so a controller shares
      // it instead of creating a second one over the same elements. Two caches would measure
      // twice and invalidate on two policies — the stale-rect bug wearing a new hat.
      return ensureCache();
    },

    rectOf(id: string): Rect | undefined {
      const slot = slots.get(id);
      if (slot === undefined) return undefined;
      const measured = rects.get(id);
      if (measured !== undefined && measured.version === registryVersion) return measured.rect;
      // Disabled nodes are measured like any other: their slot is still reserved, and the
      // controller — not the registry — is what ignores them.
      //
      // Transform-agnostic: a list collects rects from its layout slots, not from the
      // transforms it is still writing. The option is passed where the choice is made
      // rather than left to the cache's default.
      const cacheUsed = ensureCache();
      const rect = cacheUsed.read(slot.element, { ignoreTransform: true });
      // A zero box is not stored: it is what an element that is not rendered reports, and caching
      // it would make "the rect" permanently wrong for an element that mounts before its layout
      // (jsdom always, a browser for a display:none row). The cost of not caching it is one read
      // per access for an element that is visibly absent.
      if (rect.width !== 0 || rect.height !== 0) {
        rects.set(id, { rect, version: registryVersion });
      } else {
        // The cache holds a box per element and would hand the same zero back forever, so the
        // element is evicted from it rather than only from the map above: the next read measures,
        // which is what makes a row that mounted before its layout correct itself.
        cacheUsed.invalidate(slot.element);
      }
      return rect;
    },

    invalidate(id?: string): void {
      if (id === undefined) {
        rects.clear();
        cache?.invalidate();
        return;
      }
      const slot = slots.get(id);
      // An unknown id cannot address a cache entry (the cache keys by element), and
      // clearing everything instead would be the opposite of what the caller asked for.
      if (slot === undefined) return;
      rects.delete(id);
      cache?.invalidate(slot.element);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      slots.clear();
      rects.clear();
      draggableList = [];
      droppableList = [];
      const stop = unsubscribeCache;
      unsubscribeCache = null;
      // Unsubscribe before disposing the cache. The cache drops its listeners too, but
      // relying on that would make this module depend on the cache's teardown order.
      if (stop !== null) stop();
      const stopDom = stopObservingDom;
      stopObservingDom = null;
      if (stopDom !== null) stopDom();
      const owner = cache;
      cache = null;
      if (owner !== null) owner.dispose();
    },
  };

  /**
   * Removes one role of one id.
   *
   * Identity, not the id alone: a second call after the id was re-registered by a
   * remounted item must not remove the newcomer, and the idempotence the contract asks for
   * falls out of the same check. The slot itself goes only when both roles are gone, so
   * unregistering the draggable half of a sortable row does not also unregister its
   * droppable half.
   */
  function unregister(id: string, node: DraggableNode | DroppableNode, role: "draggable" | "droppable"): void {
    const slot = slots.get(id);
    if (slot === undefined) return;
    if (role === "draggable") {
      if (slot.draggable !== node) return;
      delete slot.draggable;
    } else {
      if (slot.droppable !== node) return;
      delete slot.droppable;
    }
    if (slot.draggable === undefined && slot.droppable === undefined) {
      slots.delete(id);
      rects.delete(id);
      // The cache keys by element: dropping the measurement here is what keeps an
      // unregistered element from staying measured (and retained) until the next scroll.
      cache?.invalidate(slot.element);
    }
    rebuild();
  }
}

/** The space a controller created for itself, when the host passed none. */
export type { DragSpace };
