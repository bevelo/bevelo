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
// An `elbow-avoid` connector also depends on the elements around it. Its route is solved against the
// obstacles listed over its search region (`avoidRegion`), which comes from its endpoints alone. The
// view remembers, per such connector, that region and the ids it routed around. A change to an element
// that was one of those ids, or whose box now touches the region, is reported as a change to the
// connector. Every other change leaves it cached. The cost of that check is one box test per avoiding
// connector per changed element.
//
// A connector's label is part of its bounds: the box is the union of the line's reach and the label's
// box (`connectorGeometry`). `geometry(id)` hands out the route and label box the bounds came from, so
// paint and hit testing read the same solve instead of routing again.
//
// @experimental — may change in any minor release.

import { notifyListeners } from "@bevelo/runtime/store";
import type { Point, Rect } from "./surface";
import {
  ELBOW_AVOID_MARGIN,
  avoidObstacles,
  avoidRegion,
  connectorBounds,
  connectorGeometry,
  centreOf,
  freeEndBox,
  isFreeEnd,
  isUsableBox,
  isUsableStroke,
} from "./connector";
import type { CanvasConnectorFields, ConnectorGeometry, ConnectorPredicate } from "./connector";
import { isGeometryField } from "./fields";
import { sameOutline } from "./outline";
import type { ConnectorOutline } from "./outline";
import { WHOLE, rectsIntersect, sameRect } from "./geometry";
import { compareOrder } from "./order";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";

/** What {@link deriveConnectors} takes. */
export interface DeriveConnectorsOptions<T extends CanvasElement> {
  /** The document to view. The view reads it and passes writes on, except connector geometry. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's connector predicate. Pass the same instance given to `createCanvasSession`. */
  readonly isConnector: ConnectorPredicate<T>;
  /**
   * Which elements an `elbow-avoid` connector routes around. Connectors and the connector's own two
   * endpoints never are. Defaults to every other element.
   */
  readonly isObstacle?: (element: T) => boolean;
  /**
   * The edge a connector meets on an element, when that edge is not its box: a diamond, an ellipse.
   * Unset, or `undefined` for an element, keeps the box. See `endPoint`.
   */
  readonly outline?: ((element: T) => ConnectorOutline | undefined) | undefined;
}

/** A document view with derived connector bounds. */
export interface DerivedConnectors<T extends CanvasElement> {
  readonly document: CanvasEditableDocument<T>;
  /**
   * The route, label box and bounds a connector is drawn and hit by, from the same solve as its
   * derived bounds. `undefined` for an id that is not a connector, or one with no route.
   */
  geometry(id: string): ConnectorGeometry | undefined;
  /** Stops listening to the underlying document. Terminal. */
  destroy(): void;
}

function isFiniteRect(box: Rect): boolean {
  return Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height);
}

/** Creates a view over a document in which connectors' bounds are derived from their endpoints. */
export function deriveConnectors<T extends CanvasElement>(options: DeriveConnectorsOptions<T>): DerivedConnectors<T> {
  const { document: inner, isConnector } = options;
  const isObstacle = options.isObstacle ?? (() => true);
  const outlineOf = options.outline ?? (() => undefined);
  // Each endpoint's outline as last seen, so a change of shape that keeps the box re-solves too.
  const lastOutlines = new Map<string, ConnectorOutline | undefined>();
  const listeners = new Set<(change: CanvasChange) => void>();
  // Each connector's endpoint ids as last indexed, and each endpoint id to the connectors naming it.
  const ends = new Map<string, { readonly fromId: string; readonly toId: string }>();
  const dependents = new Map<string, Set<string>>();
  // Solved connectors, dropped whenever the connector or one of its endpoints changes.
  const solved = new Map<string, T>();
  // The stored element each solved entry was computed from: a new stored object invalidates it.
  const cachedFrom = new Map<string, T>();
  // The geometry each solved entry came from, `undefined` when it had no route.
  const shapes = new Map<string, ConnectorGeometry | undefined>();
  // Per avoiding connector, as of its last solve: the region it searched and the ids it routed around.
  const surroundings = new Map<string, { readonly region: Rect; readonly ids: ReadonlySet<string> }>();
  // Track last-seen non-connector bounds to skip re-solving on style/text edits, and cache derived bounds.
  const lastBounds = new Map<string, Rect>();
  const derivedBounds = new Map<string, Rect>();
  let destroyed = false;

  const addDependent = (endpoint: string, connectorId: string): void => {
    let set = dependents.get(endpoint);
    if (set === undefined) {
      set = new Set<string>();
      dependents.set(endpoint, set);
    }
    set.add(connectorId);
  };

  const removeDependent = (endpoint: string, connectorId: string): void => {
    const set = dependents.get(endpoint);
    if (set === undefined) return;
    set.delete(connectorId);
    if (set.size === 0) dependents.delete(endpoint);
  };

  const link = (connectorId: string, fromId: string, toId: string): void => {
    unlink(connectorId);
    ends.set(connectorId, { fromId, toId });
    addDependent(fromId, connectorId);
    if (toId !== fromId) addDependent(toId, connectorId);
  };

  const unlink = (connectorId: string): void => {
    const previous = ends.get(connectorId);
    if (previous === undefined) return;
    ends.delete(connectorId);
    removeDependent(previous.fromId, connectorId);
    if (previous.toId !== previous.fromId) removeDependent(previous.toId, connectorId);
  };

  /** The obstacles an avoiding connector routes around, recorded so a change to one re-solves it. */
  const obstaclesFor = (connector: T & CanvasConnectorFields, from: Rect, to: Rect): Rect[] => {
    const region = avoidRegion(from, to);
    const ids = new Set<string>();
    const boxes: Rect[] = [];
    if (isFiniteRect(region)) {
      for (const element of inner.list(region)) {
        if (element.id === connector.fromId || element.id === connector.toId) continue;
        if (isConnector(element) || !isObstacle(element)) continue;
        if (rectsIntersect(element.bounds, region)) {
          ids.add(element.id);
          boxes.push(element.bounds);
        }
      }
    }
    surroundings.set(connector.id, { region, ids });
    return avoidObstacles(from, to, boxes);
  };

  /** One end of a connector: its free point, or the element it names. `undefined` when it has neither. */
  const endOf = (id: string, point: Point | undefined): { box: Rect; outline: ConnectorOutline | undefined } | undefined => {
    if (isFreeEnd(point)) return { box: freeEndBox(point), outline: undefined };
    const element = inner.get(id);
    if (element === undefined || isConnector(element) || !isUsableBox(element.bounds)) return undefined;
    return { box: element.bounds, outline: outlineOf(element) };
  };

  /** The box a connector has now and the geometry it came from; no box when it keeps its stored one. */
  const solve = (connector: T & CanvasConnectorFields): { box: Rect | undefined; shape: ConnectorGeometry | undefined } => {
    const none = { box: undefined, shape: undefined };
    if (connector.routing !== "elbow-avoid") surroundings.delete(connector.id);
    if (!isUsableStroke(connector.strokeWidth)) return none;
    const from = endOf(connector.fromId, connector.fromPoint);
    const to = endOf(connector.toId, connector.toPoint);
    if (from === undefined || to === undefined) return none;
    const obstacles = connector.routing === "elbow-avoid" ? obstaclesFor(connector, from.box, to.box) : undefined;
    // A free end sits exactly on its point.
    const fields = {
      ...connector,
      fromAnchor: isFreeEnd(connector.fromPoint) ? ("centre" as const) : connector.fromAnchor,
      toAnchor: isFreeEnd(connector.toPoint) ? ("centre" as const) : connector.toAnchor,
    };
    const shape = connectorGeometry(fields, from.box, to.box, obstacles, { from: from.outline, to: to.outline });
    const next = shape?.bounds ?? connectorBounds([centreOf(from.box), centreOf(to.box)], connector.strokeWidth);
    return isFiniteRect(next) ? { box: next, shape } : { box: undefined, shape };
  };

  /** An element as this view returns it: connectors carry their derived box. */
  const view = (element: T): T => {
    if (!isConnector(element)) return element;
    const cached = solved.get(element.id);
    if (cached !== undefined && cachedFrom.get(element.id) === element) return cached;
    const { box, shape } = solve(element);
    const next = box === undefined || sameRect(box, element.bounds) ? element : ({ ...element, bounds: box } as T);
    solved.set(element.id, next);
    cachedFrom.set(element.id, element);
    shapes.set(element.id, shape);
    derivedBounds.set(element.id, next.bounds);
    return next;
  };
  const forget = (id: string): void => {
    solved.delete(id);
    cachedFrom.delete(id);
    shapes.delete(id);
    derivedBounds.delete(id);
  };

  const emit = (change: CanvasChange): void => {
    if (change.ids.length === 0) return;
    notifyListeners(listeners, change);
  };

  const onChange = (change: CanvasChange): void => {
    if (destroyed) return;
    const affected = new Set<string>();
    for (const id of change.ids) {
      forget(id);
      if (change.kind === "remove") {
        lastBounds.delete(id);
        for (const connectorId of dependents.get(id) ?? []) affected.add(connectorId);
        for (const [connectorId, around] of surroundings) {
          if (connectorId !== id && around.ids.has(id)) affected.add(connectorId);
        }
        unlink(id);
        surroundings.delete(id);
        continue;
      }
      const element = inner.get(id);
      const elementIsConnector = element !== undefined && isConnector(element);
      const wasConnector = ends.has(id);
      let geometryChanged = change.kind === "add" || element === undefined || elementIsConnector || wasConnector;
      if (element !== undefined && !elementIsConnector) {
        const previous = lastBounds.get(id);
        const outline = outlineOf(element);
        if (previous !== undefined && sameRect(previous, element.bounds) && sameOutline(lastOutlines.get(id), outline)) {
          geometryChanged = false;
        } else {
          lastBounds.set(id, element.bounds);
          lastOutlines.set(id, outline);
          geometryChanged = true;
        }
      } else {
        lastBounds.delete(id);
        lastOutlines.delete(id);
      }
      if (geometryChanged) {
        for (const connectorId of dependents.get(id) ?? []) affected.add(connectorId);
        // An avoiding connector re-solves when an element it routed around changes, or when an element
        // now reaches into its region.
        const now = element === undefined || elementIsConnector ? undefined : element;
        for (const [connectorId, around] of surroundings) {
          if (connectorId === id) continue;
          if (around.ids.has(id) || (now !== undefined && rectsIntersect(now.bounds, around.region))) {
            affected.add(connectorId);
          }
        }
      }
      if (element !== undefined && elementIsConnector) link(id, element.fromId, element.toId);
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
    else {
      lastBounds.set(element.id, element.bounds);
      lastOutlines.set(element.id, outlineOf(element));
    }
  }

  const mayIntersectConnector = (connectorId: string, rect: Rect): boolean => {
    const cached = derivedBounds.get(connectorId);
    if (cached !== undefined) return rectsIntersect(cached, rect);
    const ep = ends.get(connectorId);
    if (ep === undefined) return true;
    const conn = inner.get(connectorId);
    if (conn === undefined) return false;
    const fields = conn as unknown as CanvasConnectorFields;
    const fromEl = endOf(ep.fromId, fields.fromPoint)?.box;
    const toEl = endOf(ep.toId, fields.toPoint)?.box;
    if (fromEl === undefined || toEl === undefined || !isFiniteRect(fromEl) || !isFiniteRect(toEl)) return true;
    const stroke = (conn as unknown as CanvasConnectorFields).strokeWidth;
    const pad = ELBOW_AVOID_MARGIN + (Number.isFinite(stroke) && stroke > 0 ? stroke * 4 : 8) + 260;
    const left = Math.min(fromEl.x, toEl.x) - pad;
    const top = Math.min(fromEl.y, toEl.y) - pad;
    const right = Math.max(fromEl.x + fromEl.width, toEl.x + toEl.width) + pad;
    const bottom = Math.max(fromEl.y + fromEl.height, toEl.y + toEl.height) + pad;
    return rectsIntersect({ x: left, y: top, width: right - left, height: bottom - top }, rect) ||
      rectsIntersect(conn.bounds, rect);
  };

  const document: CanvasEditableDocument<T> = {
    list(rect: Rect): readonly T[] {
      if (ends.size === 0) return inner.list(rect);
      const found = inner.list(rect).map(view);
      // A connector whose stored box is elsewhere is not in the inner answer, but its derived box
      // may intersect `rect`.
      const seen = new Set<string>();
      for (let i = 0; i < found.length; i += 1) seen.add(found[i]!.id);
      let added = false;
      for (const connectorId of ends.keys()) {
        if (seen.has(connectorId)) continue;
        if (!mayIntersectConnector(connectorId, rect)) continue;
        const element = inner.get(connectorId);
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
    geometry(id: string): ConnectorGeometry | undefined {
      const element = inner.get(id);
      if (element === undefined || !isConnector(element)) return undefined;
      view(element);
      return shapes.get(id);
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      listeners.clear();
      ends.clear();
      dependents.clear();
      solved.clear();
      cachedFrom.clear();
      shapes.clear();
      surroundings.clear();
      lastBounds.clear();
      derivedBounds.clear();
    },
  };
}
