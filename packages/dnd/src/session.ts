// The drag session is the state machine from the spec: idle, pending, dragging,
// settling. It owns the phase, the delta, the over id and the prospective order;
// the sensor owns the device, the collision strategy owns the geometry and the
// binding owns the DOM. Nothing here reads the clock, because every drag event
// already carries the time it happened.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import {
  createSpatialIndex,
  type CollisionCandidate,
  type SpatialIndex,
  type Strategy,
} from "./collision";
import type { Point } from "./geometry";
import { translateRect } from "./geometry";
import type { DragEvent, SensorReducer } from "./sensors";
import type { DragItem } from "./sortable";
import { applySort } from "./sortable";

/** The four phases every drag attempt passes through, or returns to. */
export type DragPhase = "idle" | "pending" | "dragging" | "settling";

/**
 * What the machine remembers. Everything is a plain value so a subscriber can
 * diff two states without asking the session for more.
 *
 * activeId is undefined in idle and after settling; delta is measured from the
 * point the drag activated, not from the pointerdown, so a press that never
 * became a drag never moves anything.
 */
export interface DragContext {
  readonly activeId: string | undefined;
  readonly startedAt: number;
  readonly delta: Point;
  readonly overId: string | undefined;
  readonly order: readonly string[];
}

/** A phase and its context: one snapshot, replaced as a whole on every change. */
export interface DragState {
  readonly phase: DragPhase;
  readonly context: DragContext;
}

/**
 * What the session needs to run.
 *
 * The items are here because a session cannot collide without measured rects,
 * and measuring is the binding layer's job: the spec's option list gains
 * "items" rather than the session reaching for the DOM. A binding refreshes them
 * with setItems while scrolling or resizing.
 */
export interface DragSessionOptions<SensorState, Event> {
  /** The device transducer; its drag events drive the machine. */
  readonly sensor: SensorReducer<SensorState, Event>;
  /** Decides what the active item is over on every move. */
  readonly collision: Strategy;
  /** The measured items, in document order. */
  readonly items: readonly DragItem[];
  /** When true the session also computes the prospective order while dragging. */
  readonly sortable?: boolean;
}

/**
 * The handle a binding holds.
 *
 * dispatch takes a sensor event (a pointer event, a keydown), not a drag event:
 * the session is the only place that knows how the two halves connect, and a
 * binding that could send drag events directly could skip the sensor's rules.
 */
export interface DragSession<Event> {
  /** The current snapshot; stable between dispatches. */
  readonly state: DragState;
  /** Feeds one device event through the sensor and applies what it emits. */
  dispatch(event: Event): void;
  /** Abandons the drag from outside the sensor (Escape, unmount, a route change). */
  cancel(): void;
  /** Ends the settling phase once the binding's animation is done. */
  settle(): void;
  /** Replaces the measurements; safe to call at any phase. */
  setItems(items: readonly DragItem[]): void;
  /** Notifies on every committed change; returns the unsubscribe. */
  subscribe(listener: (state: DragState) => void): () => void;
}

const ORIGIN: Point = { x: 0, y: 0 };

/**
 * Creates the machine.
 *
 * A sensor event is fed to the sensor first; the drag events it emits are
 * applied in order and subscribers are notified once per dispatch, never once
 * per emitted event. That keeps a keyboard activation (start and activate in one
 * keypress) a single render.
 */
export function createDragSession<SensorState, Event>(
  options: DragSessionOptions<SensorState, Event>,
): DragSession<Event> {
  const { sensor, collision } = options;
  const sortable = options.sortable ?? false;
  let items = options.items;
  let sensorState: SensorState | undefined;
  let lastPointer: Point | undefined;
  let cachedCandidates: CollisionCandidate[] | undefined;
  let cachedSpatialIndex: SpatialIndex | undefined;
  const listeners = new Set<(state: DragState) => void>();

  const itemIds = (): readonly string[] => items.map((item) => item.id);

  function getCandidates(): {
    readonly candidates: CollisionCandidate[];
    readonly spatialIndex: SpatialIndex | undefined;
  } {
    if (cachedCandidates === undefined) {
      const list: CollisionCandidate[] = [];
      for (const item of items) {
        if (item.droppable === false) continue;
        list.push({ id: item.id, rect: item.rect });
      }
      cachedCandidates = list;
      cachedSpatialIndex = list.length >= 64 ? createSpatialIndex(list) : undefined;
    }
    return { candidates: cachedCandidates, spatialIndex: cachedSpatialIndex };
  }

  function idle(): DragState {
    return {
      phase: "idle",
      context: {
        activeId: undefined,
        startedAt: 0,
        delta: ORIGIN,
        overId: undefined,
        order: itemIds(),
      },
    };
  }

  let state: DragState = idle();

  function overFor(activeId: string, delta: Point): string | undefined {
    const index = items.findIndex((item) => item.id === activeId);
    const activeItem = index < 0 ? undefined : items[index];
    if (activeItem === undefined) return undefined;
    const { candidates, spatialIndex } = getCandidates();
    const hit = collision({
      active: {
        id: activeId,
        rect: translateRect(activeItem.pinnedRect ?? activeItem.rect, delta),
      },
      candidates,
      ...(lastPointer === undefined ? {} : { pointer: lastPointer }),
      ...(spatialIndex === undefined ? {} : { spatialIndex }),
    });
    return hit?.id;
  }

  function orderFor(activeId: string, overId: string | undefined): readonly string[] {
    if (!sortable || overId === undefined) return itemIds();
    return applySort(items, activeId, overId);
  }

  /** Applies one drag event; true when the snapshot changed. */
  function apply(event: DragEvent): boolean {
    const { phase, context } = state;

    switch (event.type) {
      case "start": {
        if (phase === "pending" || phase === "dragging") return false;
        // A press on something we have no rect for cannot collide with anything,
        // so it is ignored rather than started with a zero rect.
        if (!items.some((item) => item.id === event.id)) return false;
        lastPointer = undefined;
        state = {
          phase: "pending",
          context: {
            activeId: event.id,
            startedAt: event.atTime,
            delta: ORIGIN,
            overId: undefined,
            order: itemIds(),
          },
        };
        return true;
      }

      case "activate": {
        if (phase !== "pending" || context.activeId === undefined) return false;
        // No collision yet: at delta 0 the active item ties with its neighbours
        // (the first candidate wins), so colliding here would reorder the list on
        // a press that has not moved. The first move decides what it is over.
        state = { phase: "dragging", context: { ...context } };
        return true;
      }

      case "move": {
        if (phase !== "dragging" || context.activeId === undefined) return false;
        if (event.pointer !== undefined) lastPointer = event.pointer;
        const delta = { x: context.delta.x + event.by.x, y: context.delta.y + event.by.y };
        const overId = overFor(context.activeId, delta);
        state = {
          phase: "dragging",
          context: { ...context, delta, overId, order: orderFor(context.activeId, overId) },
        };
        return true;
      }

      case "drop": {
        // Dropping from pending is a press that never crossed the threshold: the
        // click survives, the machine simply goes home.
        if (phase === "pending") {
          lastPointer = undefined;
          state = idle();
          return true;
        }
        if (phase !== "dragging") return false;
        state = { phase: "settling", context: { ...context } };
        return true;
      }

      case "cancel": {
        if (phase === "idle") return false;
        lastPointer = undefined;
        // The reason is the binding's business (it announces it); every cancel
        // returns the machine home the same way, so it is not branched on here.
        state = idle();
        // The sensor is reset to "never seen an event" rather than sent a
        // synthetic cancel: its state is opaque here, and a fresh sensor cannot
        // emit a stale drop after an external cancel.
        sensorState = undefined;
        return true;
      }

      case "settle": {
        if (phase !== "settling") return false;
        lastPointer = undefined;
        // Keep the committed order and delta so a late subscriber still sees
        // where the item landed; setItems re-derives the order from the DOM.
        state = { phase: "idle", context: { ...context, activeId: undefined, overId: undefined, delta: ORIGIN } };
        return true;
      }
    }

    return false;
  }

  function notify(): void {
    // A listener may subscribe or unsubscribe during notification. Iterate a copy: a live Set
    // whose next entry is deleted mid-notification skips it, which is the one thing this
    // comment promised not to do.
    for (const listener of [...listeners]) listener(state);
  }

  function dispatch(event: Event): void {
    const result = sensor(sensorState, event);
    sensorState = result.state;
    let changed = false;
    for (const dragEvent of result.emit ?? []) {
      if (apply(dragEvent)) changed = true;
    }
    if (changed) notify();
  }

  function cancel(): void {
    if (apply({ type: "cancel", reason: "external" })) notify();
  }

  function settle(): void {
    if (apply({ type: "settle" })) notify();
  }

  function setItems(next: readonly DragItem[]): void {
    items = next;
    cachedCandidates = undefined;
    cachedSpatialIndex = undefined;
    const { phase, context } = state;

    if (phase === "dragging" && context.activeId !== undefined) {
      // Measurements changed mid-drag (a scroll, a resize): the over id and the
      // order are wrong until they are recomputed against the new rects.
      const overId = overFor(context.activeId, context.delta);
      const nextOrder = orderFor(context.activeId, overId);
      if (overId === context.overId && sameIds(context.order, nextOrder)) return;
      state = {
        phase,
        context: { ...context, overId, order: nextOrder },
      };
      notify();
      return;
    }

    if (phase === "idle") {
      const nextState = idle();
      const changed = !sameIds(context.order, nextState.context.order);
      state = nextState;
      if (changed) notify();
    }
  }

  function subscribe(listener: (state: DragState) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    get state(): DragState {
      return state;
    },
    dispatch,
    cancel,
    settle,
    setItems,
    subscribe,
  };
}

/** Whether two order snapshots name the same ids in the same places. */
function sameIds(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}
