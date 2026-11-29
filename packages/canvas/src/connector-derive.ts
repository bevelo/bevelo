// Derived connectors: a document view in which every connector's bounds follow its endpoints.
//
// A connector's route is a function of its two endpoints' boxes, and the engine culls, dirties and
// hit-tests by `bounds` alone. Earlier this package wrote the recomputed box into the document when
// an endpoint moved. On a shared document every replica did that for every move it received, so one
// move produced one write per collaborator, and opening a document wrote every stale box. Deleting
// an endpoint also deleted its connectors, so restoring the endpoint could not bring them back.
//
// This view computes the box on read instead and writes nothing:
//
// - `get` and `list` return a connector with `bounds` solved from its endpoints as the view below
//   sees them, so a connector follows a drag preview as well as a committed move.
// - A connector whose endpoints give no usable box (missing, not finite, itself a connector) keeps
//   its stored bounds. It is not drawn or hit in that state (connector.ts, session.ts), and it comes
//   back the moment the endpoint does.
// - Overlapping endpoints get a placeholder box at the two centres: positive and deterministic.
// - A change to an endpoint is reported as a change to each connector that names it, so the engine
//   repaints the old and the new route.
// - A geometry write to a connector (`bounds`, `x`, `y`, `width`, `height`) is dropped: the box is
//   not the connector's to store. Every other write, insert and delete is passed on. Deleting an
//   endpoint deletes nothing else.
//
// The stored `bounds` of a connector is therefore only a placeholder for adapters that list by it.
//
// @experimental — the connector model is new; the shape may change in any minor release.

import { intersectRects } from "@ui-kit/core";
import type { Rect } from "@ui-kit/core";
import { connectorBounds, connectorExtent, centreOf, isUsableBox, isUsableStroke } from "./connector";
import type { CanvasConnectorFields, ConnectorPredicate } from "./connector";
import { isGeometryField } from "./fields";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

/** What {@link deriveConnectors} takes. */
export interface DeriveConnectorsOptions<T extends CanvasElement> {
  /** The document to view. The view reads it and passes writes on, except connector geometry. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's connector predicate. Pass the same instance given to `createCanvasSession`. */
  readonly isConnector: ConnectorPredicate<T>;
}

/** A document view with derived connector bounds. */
export interface DerivedConnectors<T extends CanvasElement> {
  readonly document: CanvasEditableDocument<T>;
  /** Stops listening to the underlying document. Terminal. */
  destroy(): void;
}

/** A box that covers every element a document can hold. */
const WHOLE: Rect = {
  x: -Number.MAX_VALUE,
  y: -Number.MAX_VALUE,
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

function isFiniteRect(box: Rect): boolean {
  return Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height);
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Creates a view over a document in which connectors' bounds are derived from their endpoints. */
export function deriveConnectors<T extends CanvasElement>(options: DeriveConnectorsOptions<T>): DerivedConnectors<T> {
  const { document: inner, isConnector } = options;
  const listeners = new Set<(change: CanvasChange) => void>();
  // Each connector's endpoint ids as last indexed, and each endpoint id to the connectors naming it.
  const ends = new Map<string, { readonly fromId: string; readonly toId: string }>();
  const dependents = new Map<string, Set<string>>();
  // Solved connectors, dropped whenever the connector or one of its endpoints changes.
  const solved = new Map<string, T>();
  // The stored element each solved entry was computed from: a new stored object invalidates it.
  const cachedFrom = new Map<string, T>();
  let destroyed = false;

  const link = (connectorId: string, fromId: string, toId: string): void => {
    unlink(connectorId);
    ends.set(connectorId, { fromId, toId });
    for (const endpoint of new Set([fromId, toId])) {
      let set = dependents.get(endpoint);
      if (set === undefined) {
        set = new Set<string>();
        dependents.set(endpoint, set);
      }
      set.add(connectorId);
    }
  };

  const unlink = (connectorId: string): void => {
    const previous = ends.get(connectorId);
    if (previous === undefined) return;
    ends.delete(connectorId);
    for (const endpoint of new Set([previous.fromId, previous.toId])) {
      const set = dependents.get(endpoint);
      if (set === undefined) continue;
      set.delete(connectorId);
      if (set.size === 0) dependents.delete(endpoint);
    }
  };

  /** The box a connector has now, or `undefined` when it keeps its stored one. */
  const solve = (connector: T & CanvasConnectorFields): Rect | undefined => {
    if (!isUsableStroke(connector.strokeWidth)) return undefined;
    const from = inner.get(connector.fromId);
    const to = inner.get(connector.toId);
    if (from === undefined || to === undefined) return undefined;
    if (isConnector(from) || isConnector(to)) return undefined;
    if (!isUsableBox(from.bounds) || !isUsableBox(to.bounds)) return undefined;
    const anchors = { from: connector.fromAnchor, to: connector.toAnchor };
    const extent = connectorExtent(connector.routing, from.bounds, to.bounds, anchors);
    const next =
      extent !== undefined
        ? connectorBounds(extent, connector.strokeWidth)
        : connectorBounds([centreOf(from.bounds), centreOf(to.bounds)], connector.strokeWidth);
    return isFiniteRect(next) ? next : undefined;
  };

  /** An element as this view returns it: connectors carry their derived box. */
  const view = (element: T): T => {
    if (!isConnector(element)) return element;
    const cached = solved.get(element.id);
    if (cached !== undefined && cachedFrom.get(element.id) === element) return cached;
    const box = solve(element);
    const next = box === undefined || sameRect(box, element.bounds) ? element : ({ ...element, bounds: box } as T);
    solved.set(element.id, next);
    cachedFrom.set(element.id, element);
    return next;
  };
  const forget = (id: string): void => {
    solved.delete(id);
    cachedFrom.delete(id);
  };

  const emit = (change: CanvasChange): void => {
    if (change.ids.length === 0) return;
    for (const listener of listeners) listener(change);
  };

  const onChange = (change: CanvasChange): void => {
    if (destroyed) return;
    const affected = new Set<string>();
    for (const id of change.ids) {
      forget(id);
      for (const connectorId of dependents.get(id) ?? []) affected.add(connectorId);
      if (change.kind === "remove") {
        unlink(id);
        continue;
      }
      const element = inner.get(id);
      if (element !== undefined && isConnector(element)) link(id, element.fromId, element.toId);
      else unlink(id);
    }
    for (const connectorId of affected) forget(connectorId);
    emit(change);
    const ids = new Set(change.ids);
    emit({ kind: "change", ids: [...affected].filter((id) => !ids.has(id) && inner.has(id)) });
  };

  const unsubscribe = inner.subscribe(onChange);
  for (const element of inner.list(WHOLE)) {
    if (isConnector(element)) link(element.id, element.fromId, element.toId);
  }

  const document: CanvasEditableDocument<T> = {
    list(rect: Rect): readonly T[] {
      const found = inner.list(rect).map(view);
      if (ends.size === 0) return found;
      // A connector whose stored box is elsewhere is not in the inner answer, but its derived box
      // may intersect `rect`.
      const seen = new Set(found.map((element) => element.id));
      let added = false;
      for (const connectorId of ends.keys()) {
        if (seen.has(connectorId)) continue;
        const element = inner.get(connectorId);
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
    has(id: string): boolean {
      return inner.has(id);
    },
    set(id: string, field: string, value: unknown): void {
      if (field === "bounds" || isGeometryField(field)) {
        const element = inner.get(id);
        if (element !== undefined && isConnector(element)) return;
      }
      inner.set(id, field, value);
    },
    subscribe(listener: (change: CanvasChange) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    insert(element: T): void {
      inner.insert(element);
    },
    delete(id: string): void {
      inner.delete(id);
    },
  };

  return {
    document,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      listeners.clear();
      ends.clear();
      dependents.clear();
      solved.clear();
      cachedFrom.clear();
    },
  };
}
