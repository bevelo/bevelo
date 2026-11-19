// The connector follower: keeps every connector's stored bounds in step with its two endpoints.
//
// A connector's route is a function of its endpoints' boxes, and the engine culls, dirties and
// hit-tests by `bounds` alone. So when an endpoint moves, the connector's box has to be recomputed
// and written, and this is the one place that does it. A host calls `followConnectors` once over its
// document and keeps the function it returns, which stops the follower. The host passes the same
// {@link ConnectorPredicate} it gave `createCanvasSession`, so one function decides what a connector
// is for both.
//
// The rules, each one a case the host would otherwise get wrong:
//
// - A write happens only when a field of the box changed, compared field by field. Comparing the
//   whole object would see a new object on every write and write forever.
// - An endpoint that is missing, not yet arrived, not finite, or itself a connector leaves the
//   connector's bounds where they were. It is not drawn in that state (see connector.ts), and the
//   stale box is replaced the moment the endpoint shows up.
// - Overlapping endpoints get a placeholder box at the two centres. Nothing is drawn for them, but
//   the box is positive and deterministic, so the document never holds a degenerate `bounds`.
// - When an endpoint is removed, every connector that names it is removed too. That is the response
//   to a delete the follower observes, local or remote; a missing endpoint that has not arrived yet
//   is not a removal and removes nothing.
//
// The bounds are derived data stored in the document. types.ts records this as the one deliberate
// exception to "derived data does not cross the boundary".
//
// @experimental — the connector model is new; the shape may change in any minor release.

import { connectorBounds, connectorExtent, centreOf, isUsableBox, isUsableStroke } from "./connector";
import type { CanvasConnectorFields, ConnectorPredicate } from "./connector";
import type { CanvasChange, CanvasEditableDocument, CanvasElement } from "./types";
import type { Rect } from "@ui-kit/core";

/** What {@link followConnectors} takes. */
export interface FollowConnectorsOptions<T extends CanvasElement> {
  /** The document to follow. The follower reads it and writes connector bounds and cascade removes. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's connector predicate. Pass the same instance given to `createCanvasSession`. */
  readonly isConnector: ConnectorPredicate<T>;
}

/**
 * A box that covers every element a document can hold.
 *
 * Infinite width and height from the most negative finite origin reach past any element bounds
 * that is itself finite. Using `Number.MAX_VALUE` rather than `-Infinity` keeps `x + width` out of
 * `NaN` territory.
 */
const WHOLE: Rect = {
  x: -Number.MAX_VALUE,
  y: -Number.MAX_VALUE,
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

/** Whether all four fields of a box are finite, so it can be stored as a connector's bounds. */
function isFiniteRect(box: Rect): boolean {
  return Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height);
}

/**
 * Makes a document's connectors follow their endpoints. Returns the function that stops it.
 *
 * Attaching scans the whole document once: it indexes each connector's endpoints and brings every
 * connector's bounds up to date, so a document loaded with stale bounds is repaired at attach.
 * After that the follower works from the change stream, and it keeps its endpoint index in step
 * with every connector add, change and removal.
 */
export function followConnectors<T extends CanvasElement>(options: FollowConnectorsOptions<T>): () => void {
  const { document, isConnector } = options;
  // Each connector's endpoint ids as it was last indexed.
  const ends = new Map<string, { readonly fromId: string; readonly toId: string }>();
  // Each endpoint id to the connectors that name it. Kept in step with `ends`.
  const dependents = new Map<string, Set<string>>();
  let stopped = false;

  /** Records a connector's endpoints, replacing any earlier record for the same connector. */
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

  /** Forgets a connector's endpoints. A no-op for an element that was never linked. */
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

  /**
   * The bounds a connector should have now, or `undefined` when it should keep the ones it has.
   *
   * `undefined` covers every dangling case: a bad stroke width, a missing or non-finite endpoint,
   * or an endpoint that is itself a connector. Overlapping or nested endpoints give the placeholder.
   */
  const solve = (connector: T & CanvasConnectorFields): Rect | undefined => {
    if (!isUsableStroke(connector.strokeWidth)) return undefined;
    const from = document.get(connector.fromId);
    const to = document.get(connector.toId);
    if (from === undefined || to === undefined) return undefined;
    if (isConnector(from) || isConnector(to)) return undefined;
    if (!isUsableBox(from.bounds) || !isUsableBox(to.bounds)) return undefined;
    const anchors = { from: connector.fromAnchor, to: connector.toAnchor };
    const extent = connectorExtent(connector.routing, from.bounds, to.bounds, anchors);
    // No extent: the endpoints overlap, one sits inside the other, or the route does not fit in a
    // finite box. Nothing is drawn, so the placeholder only has to be positive and stable.
    const next =
      extent !== undefined
        ? connectorBounds(extent, connector.strokeWidth)
        : connectorBounds([centreOf(from.bounds), centreOf(to.bounds)], connector.strokeWidth);
    // A box with an infinite field is not stored: the caller keeps the bounds it has.
    return isFiniteRect(next) ? next : undefined;
  };

  /** Writes one connector's bounds, field by field, and only if a field differs. */
  const writeIfChanged = (connectorId: string, next: Rect): void => {
    const current = document.get(connectorId);
    if (current === undefined) return;
    const bounds = current.bounds;
    if (
      bounds.x === next.x &&
      bounds.y === next.y &&
      bounds.width === next.width &&
      bounds.height === next.height
    ) {
      return;
    }
    document.set(connectorId, "bounds", next);
  };

  /** Brings one connector's bounds up to date, if it is a connector and has a value to write. */
  const refresh = (connectorId: string): void => {
    const element = document.get(connectorId);
    if (element === undefined || !isConnector(element)) return;
    const next = solve(element);
    if (next !== undefined) writeIfChanged(connectorId, next);
  };

  /**
   * Reacts to one change.
   *
   * A removed element is unlinked, and every connector that named it is deleted. A connector that
   * was added or changed is linked to its current endpoints and refreshed. A non-connector that
   * changed refreshes every connector that names it, because its box may be what they follow.
   */
  const onChange = (change: CanvasChange): void => {
    if (stopped) return;
    if (change.kind === "remove") {
      for (const id of change.ids) {
        unlink(id);
        // A copy: deleting a dependent unlinks it, which must not change the set being walked.
        for (const connectorId of [...(dependents.get(id) ?? [])]) document.delete(connectorId);
      }
      return;
    }
    for (const id of change.ids) {
      const element = document.get(id);
      if (element === undefined) {
        unlink(id);
      } else if (isConnector(element)) {
        link(id, element.fromId, element.toId);
      } else {
        // An element that stopped being a connector no longer has endpoints to follow.
        unlink(id);
      }
    }
    for (const id of change.ids) {
      const element = document.get(id);
      if (element === undefined) continue;
      if (isConnector(element)) {
        refresh(id);
      } else {
        for (const connectorId of [...(dependents.get(id) ?? [])]) refresh(connectorId);
      }
    }
  };

  const unsubscribe = document.subscribe(onChange);

  // Attach: index every connector that is already here, then bring each one's bounds up to date.
  // The index is complete before the first write, so a write's own change finds its endpoints.
  const present = document.list(WHOLE);
  for (const element of present) {
    if (isConnector(element)) link(element.id, element.fromId, element.toId);
  }
  for (const element of present) {
    if (isConnector(element)) refresh(element.id);
  }

  return (): void => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
    ends.clear();
    dependents.clear();
  };
}
