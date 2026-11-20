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

// The canonical sortable: one controller, one measurement, one plan.
//
// Read the wiring in this order:
//
//   1. the host owns the order (useState) — the engine never reorders the DOM;
//   2. the controller owns the gesture (press, activation, collision, the prospective order);
//   3. the plan is data (id -> offset), and every row owns a stage whose two tracks read
//      that offset as their intent — so the displaced rows travel by the house spring and
//      the row under the pointer is jumped, because direct manipulation is not motion.

/** Eight rows: enough that the gap opens somewhere other than next to the cursor. */
const SEED: readonly string[] = [
  "Inbox",
  "Triage",
  "Billing",
  "Retention",
  "Growth",
  "Design",
  "Ops",
  "Trust",
];

/** One row's engine: the stage and the two lanes its transform is composed from. */
interface RowRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

/** What the view reads of a drag. Where the other rows go is the engine's business. */
interface Live {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
  /** The order the list would have if the drag ended now. */
  readonly order: readonly string[];
}

const IDLE: Live = { phase: "idle", activeId: undefined, overId: undefined, order: [] };

/** Whether two orders name the same ids in the same places, so a re-render can be skipped. */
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
  /** One rig per row id, kept by the reconciling effect below. */
  const rigs = useRef(new Map<string, RowRig>());
  /** The plan as the tracks read it: a ref, because a pointermove must not render React. */
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  /** The unregister + detach pair per attached id, so a reorder can let go of all of them. */
  const detach = useRef(new Map<string, () => void>());
  /** The registration order the space currently holds, as a comparable string. */
  const registered = useRef("");

  /**
   * The loop the drag and every row share. Created on first use, because a server render
   * has no frame to ask for and no element to measure.
   */
  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  /**
   * Writes one plan as intent.
   *
   * The plan is data: it says how far each *displaced* row should move, and an id missing
   * from it is a row that keeps its slot. The active row is absent from the controller's
   * plan on purpose — it follows the pointer — so its delta is added here and jumped into
   * its lanes: the pointer is not an animation, and a spring under the finger reads as lag.
   */
  const applyPlan = useCallback(
    (snapshot: DragSnapshot, plan: ReadonlyMap<string, PlanEntry>): void => {
      const next = new Map<string, PlanEntry>(plan);
      if (snapshot.activeId !== undefined) {
        // delta + compensation: the pointer's travel plus how far the layout
        // scrolled out from under the drag — the row stays glued to the finger
        // while the list moves beneath it (zero without a scroll).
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
        // One request per row: registering a job is not standing demand, so a row whose
        // target changed has to say so or the loop stays asleep.
        rig.stage.request();
      }
    },
    [],
  );

  /** Puts every row back on its layout slot with no travel: used when the layout is about to move. */
  const snapHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) {
      rig.x.jump(0);
      rig.y.jump(0);
      rig.stage.flush();
    }
  }, []);

  /** Lets the rows spring home: a cancelled drag travelled somewhere, so it travels back. */
  const releaseHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) rig.stage.request();
  }, []);

  /** Mirrors the drag into React state, but only when something visible changed. */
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
          // The host adopts the order the drag was showing, and every row is put back on
          // its slot in the same tick: the DOM is about to move the rows into exactly those
          // slots, so a spring home would animate against a layout that changed underneath
          // it. Rejected alternative: animate the drop, which is a second animation proving
          // the first one was guessing.
          setItems([...snapshot.order]);
          snapHome();
          // The host's own drop animation is over (there is none), so the controller may
          // leave its settling phase instead of waiting for a settle it will never be told.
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

  // The engine's lifetime: one loop, one registry, one controller. It owns nothing until
  // the reconciling effect below registers the rows, which is what lets this be created on
  // the first commit — before any row has a stage.
  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      // Handing the controller a space means the host fills it: the controller cannot
      // register into a registry it does not own (it would not know when to unregister).
      space: registry,
      frame: loopFrame,
      // The list's axis. A vertical strategy prefers the rows that share the dragged row's
      // column, so a row dragged half out of the list still finds a row to swap with
      // instead of jumping to whichever row happens to be nearest in both dimensions.
      collision: closestCenter,
      // A press has to travel before it is a drag, or a click that nudges the mouse by one
      // pixel reorders the list.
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
      // The loop is this demo's, not the process's: disposing it stops the frame chain and
      // cancels the jobs the controller and the stages registered on it.
      loopFrame.dispose();
      frame.current = null;
      for (const rig of rigs.current.values()) rig.stage.dispose();
      rigs.current.clear();
    };
  }, [onEvent]);

  // Reconciliation: the render's rows become engine objects. Runs after every commit (no
  // dependency list) because "a row appeared", "a row left" and "the host reordered" are
  // all commits, and there is no second source of truth to subscribe to.
  useEffect(() => {
    const registry = space.current;
    const drag = controller.current;
    const element = list.current;
    if (registry === null || drag === null || element === null) return;

    // The rows the commit just produced, in the host's order. A query rather than a ref
    // callback per row: the registry wants the element and nothing else, so the row's
    // props stay free of engine plumbing.
    const elements = new Map<string, Element>();
    for (const id of items) {
      const row = element.querySelector('[data-id="' + id + '"]');
      if (row !== null) elements.set(id, row);
    }

    // A row that left takes its stage with it. A stage owns a write job and can request
    // frames, so a leaked one keeps animating an element that is no longer in the document.
    for (const [id, rig] of rigs.current) {
      if (elements.get(id) === rig.element) continue;
      rig.stage.dispose();
      rigs.current.delete(id);
    }

    // One stage per row, created once per element. The stage is the row's only writer:
    // everything below sets an intent and asks for a frame, and the style is written there.
    for (const [id, row] of elements) {
      if (rigs.current.has(id)) continue;
      const stage = createStage(row, { frame: loop(), name: "sortable-list:" + id });
      // Two lanes, not one: the spring that closes a gap runs on the list's axis, but a
      // combined lane would couple the two axes and make a row drift sideways while it
      // settles. Each track inherits the house spring for its role.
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

    // Registration order is the list order: the controller measures the draggables in the
    // order they were registered and applySort permutes that sequence, so a host reorder is
    // a re-attach. Rejected alternative: leaving the registration order alone and trusting
    // rects, which makes the next drag sort against last render's layout.
    const signature = items.join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const id of items) {
      const row = elements.get(id);
      if (row === undefined) continue;
      const node = { id, element: row };
      // Both registrations answer different questions: registerDraggable is what the list
      // measures and orders, attach is what turns a press on the element into a drag.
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
    // Ids kept their identity but moved, so the measured slots did too. The cache listens
    // to scroll and resize, not to React; the host is the one that knows it re-rendered.
    registry.invalidate();
  });

  const order = live.phase === "idle" ? items : live.order;
  const busy = live.phase !== "idle";

  return (
    <div data-example="dnd-sortable-list">
      <div data-slot="bar">
        <button
          type="button"
          data-slot="action"
          disabled={busy}
          onClick={() => setItems((current) => [...current].reverse())}
        >
          Reverse the order
        </button>
        <p data-slot="readout">{order.join(" → ")}</p>
      </div>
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
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-sortable-list",
  group: "dnd",
  title: "A list you reorder by dragging",
  blurb:
    "Drag a row: the plan says how far every other row moves, and each row's own stage springs it there.",
  tryThis: [
    "Drag a row up or down the list",
    "Watch the readout while you drag: it shows the order the list would take",
    "Release — the row settles into the slot and the readout keeps that order",
    "Press Reverse; the engine follows the host's order rather than owning it",
  ],
  uses: ["createDragSpace", "createDragController", "closestCenter", "createStage"],
  Component: Demo,
};
