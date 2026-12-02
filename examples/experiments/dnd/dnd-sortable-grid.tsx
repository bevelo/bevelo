import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  createDragController,
  createDragSpace,
  sortablePlan,
  closestCenter,
} from "@bevelo/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  PlanEntry,
} from "@bevelo/dnd";
import { createStage } from "@bevelo/motion";
import type { Stage, Track } from "@bevelo/motion";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import type { Experiment } from "../types";

// The same plan on both axes.
//
// This file is the sortable list with two changes, and both are the ones a grid forces:
//
//   * the collision defers to closestCentre, because a tile has no "column" to prefer; and
//   * the plan is asked for with orientation "grid". controller.plan() answers with the
//     default vertical offsets, so a grid calls the same pure builder itself — the offsets
//     are the full top-left difference, which is what makes a tile that wraps to the next
//     row travel sideways as well as down.

/** Twelve tiles: four columns, three rows. */
const SEED: readonly string[] = [
  "01", "02", "03", "04",
  "05", "06", "07", "08",
  "09", "10", "11", "12",
];

interface TileRig {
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

function Demo(): JSX.Element {
  const [items, setItems] = useState<readonly string[]>(SEED);
  const [live, setLive] = useState<Live>({
    phase: "idle",
    activeId: undefined,
    overId: undefined,
    order: SEED,
  });

  const grid = useRef<HTMLDivElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, TileRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");
  // The ids in the host's order, kept where the event handler can read them: the handler
  // must not be re-created on every reorder, and the plan is built from this order.
  const order = useRef<readonly string[]>(items);
  order.current = items;

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  /** The grid's plan: the controller's own plan is vertical, so the axes are asked for here. */
  const planFor = useCallback((snapshot: DragSnapshot): ReadonlyMap<string, PlanEntry> => {
    const registry = space.current;
    const drag = controller.current;
    const activeId = snapshot.activeId;
    if (registry === null || drag === null || activeId === undefined) {
      return drag?.plan() ?? new Map();
    }
    return sortablePlan({
      // Measured slots, not the transforms the tiles are currently wearing: the space
      // measures with ignoreTransform, so a tile half way to its new slot still reports the
      // slot it is leaving.
      items: order.current.map((id) => ({ id, rect: registry.rectOf(id) })),
      activeId,
      overId: snapshot.overId,
      orientation: "grid",
    });
  }, []);

  const applyPlan = useCallback(
    (snapshot: DragSnapshot, plan: ReadonlyMap<string, PlanEntry>): void => {
      const next = new Map<string, PlanEntry>(plan);
      if (snapshot.activeId !== undefined) {
        next.set(snapshot.activeId, { x: snapshot.delta.x, y: snapshot.delta.y });
      }
      targets.current = next;
      for (const [id, rig] of rigs.current) {
        if (id === snapshot.activeId) {
          rig.x.jump(snapshot.delta.x);
          rig.y.jump(snapshot.delta.y);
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
        previous.order.length === snapshot.order.length &&
        previous.order.every((id, index) => id === snapshot.order[index])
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
          applyPlan(snapshot, planFor(snapshot));
          publish(snapshot);
          return;
        }
        case "end": {
          // The tiling is a function of the order, so the host adopting the order is the
          // whole commit: every tile then sits in a slot the layout already puts it in.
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
    [applyPlan, planFor, publish, releaseHome, snapHome],
  );

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
      // Grid defers to closestCentre: on two axes there is no perpendicular offset to
      // filter by, and both coordinates participate in "which tile am I over".
      collision: closestCenter,
      orientation: "grid",
      activation: { distance: 4 },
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
    const element = grid.current;
    if (registry === null || drag === null || element === null) return;

    const elements = new Map<string, Element>();
    for (const id of items) {
      const tile = element.querySelector('[data-id="' + id + '"]');
      if (tile !== null) elements.set(id, tile);
    }

    for (const [id, rig] of rigs.current) {
      if (elements.get(id) === rig.element) continue;
      rig.stage.dispose();
      rigs.current.delete(id);
    }

    for (const [id, tile] of elements) {
      if (rigs.current.has(id)) continue;
      const stage = createStage(tile, { frame: loop(), name: "sortable-grid:" + id });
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
      rigs.current.set(id, { element: tile, stage, x, y });
    }

    const signature = items.join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const id of items) {
      const tile = elements.get(id);
      if (tile === undefined) continue;
      const node = { id, element: tile };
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

  const shown = live.phase === "idle" ? items : live.order;
  const busy = live.phase !== "idle";

  return (
    <div data-example="dnd-sortable-grid">
      <div data-slot="bar">
        <button
          type="button"
          data-slot="action"
          disabled={busy}
          onClick={() => setItems((current) => [...current].sort())}
        >
          Reset to natural order
        </button>
        <p data-slot="readout">
          {live.phase === "idle"
            ? "sorted: " + shown.join(" ")
            : "would be: " + shown.join(" ") + " — over " + String(live.overId ?? "nothing")}
        </p>
      </div>
      <div data-slot="dnd-grid" ref={grid}>
        {items.map((id) => (
          <div
            key={id}
            data-id={id}
            data-slot="dnd-tile"
            data-dragging={live.activeId === id ? "" : undefined}
            data-over={live.overId === id ? "" : undefined}
          >
            <span data-slot="tile-index">{id}</span>
            <span data-slot="tile-label">slot {items.indexOf(id) + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-sortable-grid",
  group: "dnd",
  title: "A grid, same plan",
  blurb:
    "Twelve tiles, four columns: the plan moves a wrapped tile on both axes, not just down.",
  tryThis: [
    "Drag tile 01 to the far end — it wraps rows, so it travels sideways and down",
    "Drag a middle tile into the centre of another row",
    "Release and watch each tile settle into the slot the plan named",
  ],
  uses: ["createDragSpace", "createDragController", "sortablePlan", "closestCenter"],
  Component: Demo,
};
