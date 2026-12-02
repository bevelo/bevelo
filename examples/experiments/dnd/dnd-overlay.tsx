import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  createDragController,
  createDragSpace,
  closestCenter,
} from "@bevelo/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  PlanEntry,
  Point,
  Rect,
} from "@bevelo/dnd";
import { createStage } from "@bevelo/motion";
import type { Stage, Track } from "@bevelo/motion";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import type { Experiment } from "../types";

// The thing you are dragging.
//
// A drag that lifts the row out of the list and into a fixed overlay needs three answers the
// list example does not: where the overlay starts (the row's measured rect, taken once when
// the drag begins), how it follows (the drag delta, jumped — the pointer is not an animation),
// and how it lands (the plan names the slot; the overlay springs to it and only then does the
// host commit).
//
// The overlay is not portaled: the site's styles are scoped to the example root, so the
// overlay lives inside it and is `position: fixed`. The engine offers no portal, and a
// portal would put the node outside the scope that styles it.

const SEED: readonly string[] = [
  "Signal store",
  "Frame loop",
  "Rect cache",
  "Pointer tracker",
  "Style writer",
  "Frame beats",
];

/** A card's width and where it started, in viewport coordinates. */
interface Lifted {
  readonly id: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly slot: number;
}

/** The settle the drop animates: the order to commit once the overlay has landed. */
interface Settle {
  readonly mode: "commit" | "cancel";
  readonly order: readonly string[];
}

interface RowRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

interface OverlayRig {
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
  const [lifted, setLifted] = useState<Lifted | null>(null);

  const list = useRef<HTMLUListElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, RowRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");
  /** The overlay's own stage: the third thing that moves in this example. */
  const overlay = useRef<OverlayRig | null>(null);
  const overlayTarget = useRef<Point>({ x: 0, y: 0 });
  /** The latest delta, so an overlay that mounts a commit late starts where the pointer is. */
  const delta = useRef<Point>({ x: 0, y: 0 });
  /** What the overlay is currently settling towards, or null while a pointer owns it. */
  const settle = useRef<Settle | null>(null);
  /** The row's rect at the drag's origin: the overlay's frame of reference all the way through. */
  const origin = useRef<Rect | null>(null);

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  /** Writes a plan to the rows. The active row is a placeholder: it keeps its slot, untransformed. */
  const applyPlan = useCallback(
    (snapshot: DragSnapshot, plan: ReadonlyMap<string, PlanEntry>): void => {
      // The controller's plan already leaves the active row out; the placeholder is the row
      // itself, so there is nothing to write on it.
      targets.current = plan;
      for (const [id, rig] of rigs.current) {
        if (id === snapshot.activeId) continue;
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
        previous.order.join("|") === snapshot.order.join("|")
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

  /** The settle is finished: commit the order the drag showed, put every row back, hide the overlay. */
  const finish = useCallback((): void => {
    const pending = settle.current;
    if (pending === null) return;
    settle.current = null;
    overlayTarget.current = { x: 0, y: 0 };
    if (pending.mode === "commit") setItems([...pending.order]);
    snapHome();
    setLifted(null);
    controller.current?.settle();
    setLive((previous) => ({
      phase: "idle",
      activeId: undefined,
      overId: undefined,
      order: pending.order.length === 0 ? previous.order : pending.order,
    }));
  }, [snapHome]);

  const onEvent = useCallback(
    (event: DragLifecycleEvent): void => {
      const snapshot = event.snapshot;
      const registry = space.current;
      switch (event.type) {
        case "start": {
          const activeId = snapshot.activeId;
          const row = activeId === undefined ? undefined : registry?.rectOf(activeId);
          if (activeId === undefined || row === undefined) return;
          origin.current = row;
          delta.current = snapshot.delta;
          setLifted({
            id: activeId,
            label: activeId,
            width: row.width,
            height: row.height,
            left: row.x,
            top: row.y,
            slot: items.indexOf(activeId) + 1,
          });
          applyPlan(snapshot, controller.current?.plan() ?? new Map());
          publish(snapshot);
          return;
        }
        case "move":
        case "over": {
          delta.current = snapshot.delta;
          // The intent has to move with the jump: a track whose intent stayed at zero would
          // re-segment back to it on the next sample, which reads as the overlay snapping home
          // under the pointer.
          overlayTarget.current = { x: snapshot.delta.x, y: snapshot.delta.y };
          const rig = overlay.current;
          if (rig !== null) {
            rig.x.jump(snapshot.delta.x);
            rig.y.jump(snapshot.delta.y);
            rig.stage.flush();
          }
          applyPlan(snapshot, controller.current?.plan() ?? new Map());
          publish(snapshot);
          return;
        }
        case "end": {
          // The slot the row will occupy: the measured rect of whatever sits at that index
          // now. The layout has not reordered yet — transforms only — so this is a real slot.
          const index = snapshot.order.indexOf(snapshot.activeId ?? "");
          const slotId = index < 0 ? undefined : items[index];
          const slot = slotId === undefined ? undefined : registry?.rectOf(slotId);
          const start = origin.current;
          if (slot === undefined || start === null) {
            settle.current = { mode: "commit", order: snapshot.order };
            finish();
            return;
          }
          // The overlay springs from where the pointer left it to the slot the plan named; the
          // controller stays in its settling phase until the animation reports settled.
          settle.current = { mode: "commit", order: snapshot.order };
          overlayTarget.current = { x: slot.x - start.x, y: slot.y - start.y };
          overlay.current?.stage.request();
          publish({ ...snapshot, phase: "settling" });
          return;
        }
        case "cancel": {
          settle.current = { mode: "cancel", order: snapshot.order };
          overlayTarget.current = { x: 0, y: 0 };
          overlay.current?.stage.request();
          releaseHome();
          return;
        }
      }
    },
    [applyPlan, finish, publish, releaseHome],
  );

  /** Creates one stage per row, and attaches the drag to the row's element. */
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
      const stage = createStage(row, { frame: loop(), name: "overlay-row:" + id });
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
      detach.current.set(id, (() => {
        stop();
        unregister();
        unregisterDroppable();
      }));
    }
    registered.current = signature;
    registry.invalidate();
  });

  const overlayRef = useCallback(
    (element: HTMLDivElement | null) => {
      if (element === null) return;
      // The overlay's frame of reference is the row's rect at the drag's origin: a fixed
      // element parked there, translated by the same delta the pointer has travelled.
      const start = { x: delta.current.x, y: delta.current.y };
      overlayTarget.current = start;
      const stage = createStage(element, { frame: loop(), name: "overlay" });
      const x = stage.track({
        name: "x",
        role: "transform",
        intent: () => overlayTarget.current.x,
      });
      const y = stage.track({
        name: "y",
        role: "transform",
        intent: () => overlayTarget.current.y,
      });
      x.jump(start.x);
      y.jump(start.y);
      stage.flush();
      overlay.current = { stage, x, y };
      // The settle's completion signal, and the reason it is a frame job rather than a track
      // listener: a listener fires from inside one track's sample, so the other lane still
      // reports last frame's answer — the order of the check would decide the result. A job on
      // the commit beat runs after every track has sampled, so "the stage has settled" is the
      // whole truth there.
      const stop = loop().job({
        kind: "write",
        beat: "commit",
        name: "overlay:settle",
        run: () => {
          if (settle.current === null) return;
          if (!stage.settled) return;
          finish();
        },
      });
      return () => {
        stop();
        overlay.current = null;
        stage.dispose();
      };
    },
    [finish],
  );

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
      collision: closestCenter,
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
      finish();
      for (const rig of rigs.current.values()) rig.stage.dispose();
      rigs.current.clear();
    };
  }, [onEvent, finish]);

  const readout =
    live.phase === "settling"
      ? "landing in the slot the plan named"
      : live.phase === "dragging"
        ? "over " + String(live.overId ?? "nothing") + " — the slot it left is a placeholder"
        : "drag a row: it lifts out, and its slot stays behind as a placeholder";

  return (
    <div data-example="dnd-overlay">
      <p data-slot="readout">{readout}</p>
      <ul data-slot="dnd-list" ref={list}>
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
      {lifted === null ? null : (
        // Measured values, not designed ones: the overlay is parked exactly on the row's box
        // and sized like it, so the lift is a change of layer rather than a jump in size.
        <div
          ref={overlayRef}
          data-slot="overlay"
          data-state={live.phase}
          style={{
            left: lifted.left,
            top: lifted.top,
            width: lifted.width,
            height: lifted.height,
          }}
        >
          <span data-slot="overlay-grip" aria-hidden="true">
            ⠿
          </span>
          <span data-slot="overlay-label">{lifted.label}</span>
          <span data-slot="overlay-meta">from slot {lifted.slot}</span>
        </div>
      )}
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-overlay",
  group: "dnd",
  title: "The thing you are dragging",
  blurb:
    "The row lifts into a fixed layer that follows the pointer while its own slot stays behind as a placeholder.",
  tryThis: [
    "Press a row and drag slowly: the lifted card follows the pointer, the row stays as a dashed slot",
    "Drag it somewhere else and release: the overlay springs into the slot before the list commits",
    "Press Escape mid-drag: the overlay travels back home and nothing is committed",
  ],
  uses: ["createDragController", "createStage", "controller.settle", "Track.settled"],
  Component: Demo,
};
