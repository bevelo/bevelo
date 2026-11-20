import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  createDragController,
  createDragSpace,
  closestCenter,
} from "@ui-kit/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  PlanEntry,
} from "@ui-kit/dnd";
import { createStage } from "@ui-kit/motion";
import type { Stage, Track } from "@ui-kit/motion";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import type { Experiment } from "../types";

// The dnd-kit parity demo: a sortable list taller than its scroller.
//
// What this adds over the canonical list, each piece traced to the upstream
// behaviour it matches:
//
//   * `autoScroll` on the controller — dnd-kit's auto-scroll plugins. Hold the
//     pointer near the scroller's edge and it walks, window and nested
//     containers alike, until the layout would scroll no further.
//   * `snapshot.compensation` added to the dragged row's jump — dnd-kit's
//     scroll adjustment. The layout moves under a still pointer; without the
//     compensation the row detaches from the finger by exactly the scroll.
//   * An activation resolver — dnd-kit's PointerSensor activator split. A
//     mouse drags after 4px; a touch holds for 250ms inside a 5px tolerance,
//     so a scroll gesture wins the press instead of becoming a drag.

/** Sixty rows: tall enough that the list cannot fit its scroller. */
const SEED: readonly string[] = Array.from(
  { length: 60 },
  (_, index) => `Ticket ${String(index + 1).padStart(2, "0")}`,
);

interface RowRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

interface Live {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
  readonly order: readonly string[];
}

const IDLE: Live = { phase: "idle", activeId: undefined, overId: undefined, order: [] };

function sameOrder(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function Demo(): JSX.Element {
  const [items, setItems] = useState<readonly string[]>(SEED);
  const [live, setLive] = useState<Live>(IDLE);

  const list = useRef<HTMLUListElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, RowRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  const applyPlan = useCallback(
    (snapshot: DragSnapshot, plan: ReadonlyMap<string, PlanEntry>): void => {
      const next = new Map<string, PlanEntry>(plan);
      if (snapshot.activeId !== undefined) {
        // delta is pointer-minus-activation; compensation is how far the layout
        // scrolled out from under the drag. Their sum is where the row must be
        // for the pointer to still be holding it — the autoscroll case above
        // all, where the pointer never moved but the list did.
        next.set(snapshot.activeId, {
          x: snapshot.delta.x + snapshot.compensation.x,
          y: snapshot.delta.y + snapshot.compensation.y,
        });
      }
      targets.current = next;
      for (const [id, rig] of rigs.current) {
        if (id === snapshot.activeId) {
          const entry = next.get(id);
          rig.x.jump(entry?.x ?? 0);
          rig.y.jump(entry?.y ?? 0);
          rig.stage.flush();
          continue;
        }
        rig.stage.request();
      }
    },
    [],
  );

  const snapHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) {
      rig.x.jump(0);
      rig.y.jump(0);
      rig.stage.flush();
    }
  }, []);

  const releaseHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) rig.stage.request();
  }, []);

  const publish = useCallback((snapshot: DragSnapshot): void => {
    setLive((previous) => {
      if (
        previous.phase === snapshot.phase &&
        previous.activeId === snapshot.activeId &&
        previous.overId === snapshot.overId &&
        sameOrder(previous.order, snapshot.order)
      ) {
        return previous;
      }
      return {
        phase: snapshot.phase,
        activeId: snapshot.activeId,
        overId: snapshot.overId,
        order: snapshot.order,
      };
    });
  }, []);

  const onEvent = useCallback(
    (event: DragLifecycleEvent): void => {
      const snapshot = event.snapshot;
      switch (event.type) {
        case "start":
        case "move":
        case "over": {
          const drag = controller.current;
          if (drag !== null) applyPlan(snapshot, drag.plan());
          publish(snapshot);
          return;
        }
        case "end": {
          setItems([...snapshot.order]);
          snapHome();
          controller.current?.settle();
          publish({ ...snapshot, phase: "idle", activeId: undefined, overId: undefined });
          return;
        }
        case "cancel": {
          releaseHome();
          publish({ ...snapshot, phase: "idle", activeId: undefined, overId: undefined });
          return;
        }
      }
    },
    [applyPlan, publish, releaseHome, snapHome],
  );

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
      collision: closestCenter,
      // The dnd-kit activator split, resolved per pointerdown: a mouse drags
      // after 4px of travel; a touch must hold still for 250ms and may drift
      // 5px — past that the gesture is a scroll and the press is abandoned.
      activation: (event) =>
        event.pointerType === "touch"
          ? { distance: Number.POSITIVE_INFINITY, delayMs: 250, tolerance: 5 }
          : { distance: 4 },
      // Edge scrolling: the window and every scrollable ancestor — this list's
      // own <ul> is one — scroll while the pointer sits in their edge zone.
      autoScroll: {},
      onEvent,
    });
    space.current = registry;
    controller.current = drag;
    return () => {
      controller.current = null;
      space.current = null;
      for (const stop of detach.current.values()) stop();
      detach.current.clear();
      registered.current = "";
      drag.dispose();
      registry.dispose();
      loopFrame.dispose();
      frame.current = null;
      for (const rig of rigs.current.values()) rig.stage.dispose();
      rigs.current.clear();
    };
  }, [onEvent]);

  useEffect(() => {
    const registry = space.current;
    const drag = controller.current;
    const element = list.current;
    if (registry === null || drag === null || element === null) return;

    const elements = new Map<string, Element>();
    for (const id of items) {
      const row = element.querySelector('[data-id="' + id + '"]');
      if (row !== null) elements.set(id, row);
    }

    for (const [id, rig] of rigs.current) {
      if (elements.get(id) === rig.element) continue;
      rig.stage.dispose();
      rigs.current.delete(id);
    }

    for (const [id, row] of elements) {
      if (rigs.current.has(id)) continue;
      const stage = createStage(row, { frame: loop(), name: "dnd-autoscroll:" + id });
      const x = stage.track({
        name: "x",
        role: "transform",
        intent: () => targets.current.get(id)?.x ?? 0,
      });
      const y = stage.track({
        name: "y",
        role: "transform",
        intent: () => targets.current.get(id)?.y ?? 0,
      });
      rigs.current.set(id, { element: row, stage, x, y });
    }

    const signature = items.join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const id of items) {
      const row = elements.get(id);
      if (row === undefined) continue;
      const node = { id, element: row };
      const unregister = registry.registerDraggable(node);
      // A sortable row is its own droppable, the way useSortable registers both: without
      // it the row is not a collision candidate and the drag has nothing to be over.
      const unregisterDroppable = registry.registerDroppable(node);
      const stop = drag.attach(node);
      detach.current.set(id, () => {
        stop();
        unregister();
        unregisterDroppable();
      });
    }
    registered.current = signature;
    registry.invalidate();
  });

  const order = live.phase === "idle" ? items : live.order;
  const busy = live.phase !== "idle";

  return (
    <div data-example="dnd-autoscroll">
      <div data-slot="bar">
        <button
          type="button"
          data-slot="action"
          disabled={busy}
          onClick={() => setItems((current) => [...current].reverse())}
        >
          Reverse the order
        </button>
        <p data-slot="readout">
          {order.length} tickets · {live.phase}
        </p>
      </div>
      <ul data-slot="dnd-list" data-scroll="" ref={list}>
        {items.map((id, index) => (
          <li
            key={id}
            data-id={id}
            data-slot="dnd-row"
            data-dragging={live.activeId === id ? "" : undefined}
            data-over={live.overId === id ? "" : undefined}
          >
            <span data-slot="dnd-grip" aria-hidden="true">
              ⠿
            </span>
            <span data-slot="dnd-label">{id}</span>
            <span data-slot="slot-number">{index + 1}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-autoscroll",
  group: "dnd",
  title: "Drag past the edge and the list scrolls",
  blurb:
    "Sixty tickets in a fixed-height scroller: hold the pointer near the top or bottom edge and the list walks while the dragged row stays glued to your finger.",
  tryThis: [
    "Drag a ticket toward the top or bottom edge of the list and hold it there",
    "The list scrolls by itself; keep the pointer still — the row still follows",
    "Drop near the far end: the order you saw is the order you get",
    "On touch, press and hold a row for a beat before dragging; a scrolling finger cancels the hold",
  ],
  uses: ["createDragSpace", "createDragController", "closestCenter", "createStage", "autoScroll", "activation resolver"],
  Component: Demo,
};
