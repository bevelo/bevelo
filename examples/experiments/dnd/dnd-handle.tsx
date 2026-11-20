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
  DraggableNode,
  PlanEntry,
} from "@ui-kit/dnd";
import { createStage } from "@ui-kit/motion";
import type { Stage, Track } from "@ui-kit/motion";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import type { Experiment } from "../types";

// Drag from the handle only.
//
// The choice lives in the node, not in the controller: a DraggableNode's optional `handle`
// is the element a press has to land on, and the pointer tracker watches only that. So the
// row's text stays its own — a press-and-drag on a sentence selects it, exactly as it would
// anywhere else — and the only thing that starts a drag is the grip.
//
// Flip the mode to compare: with no handle, the whole row is the activator and the text has
// to give up its selection (user-select: none) or the browser fights the drag for it.

const SEED: readonly string[] = [
  "Review the quarterly retention notes",
  "Ship the pricing experiment readout",
  "Rewrite the onboarding checklist",
  "Close the billing migration ticket",
  "Plan the design system audit",
  "Draft the support rotation rota",
];

type Mode = "handle" | "row";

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

function Demo(): JSX.Element {
  const [items, setItems] = useState<readonly string[]>(SEED);
  const [mode, setMode] = useState<Mode>("handle");
  const [live, setLive] = useState<Live>({
    phase: "idle",
    activeId: undefined,
    overId: undefined,
    order: SEED,
  });

  const list = useRef<HTMLUListElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, RowRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  /** Registration order + mode: a change to either is a re-attach, not a re-measure. */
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
      const stage = createStage(row, { frame: loop(), name: "handle:" + id });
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

    // The mode is part of the attachment, not a controller option: which element activates a
    // press is a property of the node, so flipping modes re-attaches. The frames, the
    // registrations and the stages survive untouched.
    const signature = mode + "::" + items.join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const id of items) {
      const row = elements.get(id);
      if (row === undefined) continue;
      const handle = mode === "handle" ? row.querySelector('[data-slot="handle"]') : null;
      // One node object for both registrations: the registry and the controller must agree
      // about which element is the row and which is the handle, and a second copy could
      // silently disagree about either.
      const node: DraggableNode =
        handle === null ? { id, element: row } : { id, element: row, handle };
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

  const hint =
    mode === "handle"
      ? "press the grip to drag — the sentence stays selectable"
      : "the whole row starts a drag — the text is no longer selectable";

  return (
    <div data-example="dnd-handle" data-mode={mode}>
      <div data-slot="bar">
        <div data-slot="modes" role="group" aria-label="What starts a drag">
          <button
            type="button"
            data-slot="mode"
            aria-pressed={mode === "handle"}
            onClick={() => setMode("handle")}
          >
            Handle only
          </button>
          <button
            type="button"
            data-slot="mode"
            aria-pressed={mode === "row"}
            onClick={() => setMode("row")}
          >
            Whole row
          </button>
        </div>
        <p data-slot="readout">
          {live.phase === "idle" ? hint : "over " + String(live.overId ?? "nothing") + " — " + hint}
        </p>
      </div>
      <ul data-slot="dnd-list" ref={list}>
        {items.map((id) => (
          <li
            key={id}
            data-id={id}
            data-slot="dnd-row"
            data-dragging={live.activeId === id ? "" : undefined}
            data-over={live.overId === id ? "" : undefined}
          >
            <span data-slot="handle" aria-hidden="true" title="drag handle">
              ⠿
            </span>
            <span data-slot="text">{id}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-handle",
  group: "dnd",
  title: "Drag from the handle only",
  blurb:
    "The node's optional handle is what starts a drag, so the row's text keeps its own selection behaviour.",
  tryThis: [
    "Select a few words of a row with the pointer — nothing drags",
    "Drag the grip on the left of a row: the row swaps places",
    "Switch to Whole row and try selecting text again — the row now starts a drag",
  ],
  uses: ["createDragSpace", "createDragController", "DraggableNode.handle"],
  Component: Demo,
};
