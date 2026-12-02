import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  createDragController,
  createDragSelection,
  createDragSpace,
  closestCenter,
} from "@bevelo/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSelection,
  DragSelectionDrop,
  DragSnapshot,
  DragSpace,
  PlanEntry,
} from "@bevelo/dnd";
import { createStage } from "@bevelo/motion";
import type { Stage, Track } from "@bevelo/motion";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import type { Experiment } from "../types";

// Several items, one drag.
//
// The controller still drags exactly one item — it owns the pointer, the collision and the
// prospective order, and none of that changes. The selection is a second lens on the same
// drag: createDragSelection reads the host's selection once, when the drag starts, freezes
// which ids travel with the primary, and publishes a plan that puts the primary's delta on
// every one of them.
//
// Two host responsibilities stay with the host, and the first is the rule hosts forget:
//
//   * a press that starts outside the selection collapses it, and the layer *reports* that
//     rather than performing it — onDragStart is where the host's selection catches up;
//   * what a block move means (drop the whole block before the row under the pointer) is the
//     host's decision, because a set has no order of its own.

const SEED: readonly string[] = [
  "Signal store",
  "Frame loop",
  "Rect cache",
  "Pointer tracker",
  "Style writer",
  "Frame beats",
  "Policy map",
  "Plan builder",
];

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

const IDLE: Live = { phase: "idle", activeId: undefined, overId: undefined, order: SEED };

function Demo(): JSX.Element {
  const [items, setItems] = useState<readonly string[]>(SEED);
  const [selection, setSelection] = useState<readonly string[]>([SEED[0] ?? "", SEED[1] ?? ""]);
  const [live, setLive] = useState<Live>(IDLE);

  const list = useRef<HTMLUListElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const layer = useRef<DragSelection | null>(null);
  const rigs = useRef(new Map<string, RowRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");
  // The host's own state, read by handlers that must not be rebuilt when it changes.
  const selectionRef = useRef<readonly string[]>(selection);
  selectionRef.current = selection;
  const itemsRef = useRef<readonly string[]>(items);
  itemsRef.current = items;

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  /**
   * Writes the selection's plan: the travelling rows take the primary's delta, the rows that
   * make room take the controller's offsets, and nothing else moves.
   */
  const applySelectionPlan = useCallback((): void => {
    const drag = controller.current;
    const selected = layer.current;
    if (drag === null || selected === null) return;
    const plan = selected.plan();
    const travelling = new Set(selected.travelling());
    targets.current = plan;
    for (const [id, rig] of rigs.current) {
      if (travelling.has(id)) {
        // Cargo keeps the group's layout: every travelling row moves by the primary's delta,
        // which is the entry the layer already wrote for it.
        const entry = plan.get(id);
        const x = entry?.x ?? 0;
        const y = entry?.y ?? 0;
        rig.x.jump(x);
        rig.y.jump(y);
        rig.stage.flush();
        continue;
      }
      rig.stage.request();
    }
  }, []);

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

  /** The host's half of a drop: what "the block goes here" means for its own order. */
  const onDrop = useCallback(
    (drop: DragSelectionDrop): void => {
      const block = drop.ids;
      const carried = new Set(block);
      const current = itemsRef.current;
      const remaining = current.filter((id) => !carried.has(id));
      const overIndex = drop.overId === undefined ? -1 : remaining.indexOf(drop.overId);
      const at = overIndex < 0 ? remaining.length : overIndex;
      setItems([...remaining.slice(0, at), ...block, ...remaining.slice(at)]);
      // The block is the selection the drag carried, and it stays selected: the next drag
      // continues from here, which is what a multi-select list feels like.
      setSelection([...block]);
      snapHome();
      controller.current?.settle();
      setLive(IDLE);
    },
    [snapHome],
  );

  const onEvent = useCallback(
    (event: DragLifecycleEvent): void => {
      const snapshot = event.snapshot;
      switch (event.type) {
        case "start":
        case "move":
        case "over": {
          applySelectionPlan();
          publish(snapshot);
          return;
        }
        case "end": {
          // The commit is the selection layer's to report (it knows which ids travelled), and
          // it reports immediately after this handler, so the rows are left where they are.
          publish({ ...snapshot, phase: "settling" });
          return;
        }
        case "cancel": {
          releaseHome();
          publish({ ...snapshot, phase: "idle", activeId: undefined, overId: undefined });
          return;
        }
      }
    },
    [applySelectionPlan, publish, releaseHome],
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
    // The layer borrows the controller: it subscribes to the same lifecycle, freezes which
    // ids travel when a drag starts, and publishes the group plan. Disposing it leaves the
    // controller working, which is why it is disposed before the controller here.
    const selected = createDragSelection({ controller: drag, ids: () => selectionRef.current });
    const stopStart = selected.onDragStart((ids) => {
      // The collapse rule, reported rather than performed: a press that started outside the
      // selection travels alone, and the host copies the reported ids back into its state.
      setSelection([...ids]);
      applySelectionPlan();
    });
    const stopDrop = selected.onDrop(onDrop);
    space.current = registry;
    controller.current = drag;
    layer.current = selected;
    return () => {
      stopStart();
      stopDrop();
      layer.current = null;
      selected.dispose();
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
  }, [applySelectionPlan, onDrop, onEvent]);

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
      const stage = createStage(row, { frame: loop(), name: "multi:" + id });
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

  /**
   * Selection is a press gesture, not a drag: shift adds or removes one row, a plain press on
   * an unselected row collapses to it. Both happen on pointerdown so the state is already
   * right when the pointer has travelled far enough to activate the drag.
   */
  const onRowPointerDown = useCallback(
    (id: string) =>
      (event: ReactPointerEvent<HTMLLIElement>): void => {
        if (event.shiftKey) {
          setSelection((current) =>
            current.includes(id)
              ? current.filter((picked) => picked !== id)
              : [...current, id],
          );
          return;
        }
        setSelection((current) => (current.includes(id) ? current : [id]));
      },
    [],
  );

  const readout =
    live.phase === "idle"
      ? "selected " + String(selection.length) + " · shift-click rows, then drag one of them"
      : "dragging " + String(live.activeId ?? "") + " · carrying " + String(selection.length);

  return (
    <div data-example="dnd-multi-select">
      <div data-slot="bar">
        <button type="button" data-slot="action" onClick={() => setSelection([])}>
          Clear selection
        </button>
        <p data-slot="readout">{readout}</p>
      </div>
      <ul data-slot="dnd-list" ref={list}>
        {items.map((id, index) => (
          <li
            key={id}
            data-id={id}
            data-slot="dnd-row"
            data-selected={selection.includes(id) ? "" : undefined}
            data-dragging={live.activeId === id ? "" : undefined}
            data-over={live.overId === id ? "" : undefined}
            onPointerDown={onRowPointerDown(id)}
          >
            <span data-slot="check" aria-hidden="true">
              {selection.includes(id) ? "◆" : "◇"}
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
  id: "dnd-multi-select",
  group: "dnd",
  title: "Drag several at once",
  blurb:
    "Shift-click to build a block, then drag one selected row: the whole block travels on the primary's delta.",
  tryThis: [
    "Shift-click two or three rows to select them",
    "Drag one of the selected rows up or down — the block keeps its layout and moves together",
    "Now release the selection and drag a single row: the layer reports that the selection collapses",
    "Shift-click a selected row again to remove it from the block",
  ],
  uses: ["createDragSelection", "createDragController", "DragSelection.plan"],
  Component: Demo,
};
