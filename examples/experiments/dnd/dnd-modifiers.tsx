import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  axisLock,
  closestCenter,
  createDragController,
  createDragSpace,
  restrictTo,
} from "@ui-kit/dnd";
import type {
  DragController,
  DragLifecycleEvent,
  DragSpace,
  Modifier,
  ModifierState,
  PlanEntry,
  Point,
} from "@ui-kit/dnd";
import { createStage } from "@ui-kit/motion";
import type { Stage, Track } from "@ui-kit/motion";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import type { Experiment } from "../types";

// Constraints: what the collision is allowed to see.
//
// A modifier is a pure rect transform between the sensor and the session: the pointer says
// "the card moved 80px right", the modifier says "the card may not go there". axisLock freezes
// one axis at the drag's origin; restrictTo clamps the card into a caller-measured region.
//
// Two facts a host has to know, and this example makes both visible:
//
//   * the chain is fixed when the controller is created — the toggles rebuild the controller,
//     which is honest, because a different chain is a different drag;
//   * restrictTo needs a rect the caller measures. Here the clamp reads the cell's rect from
//     the registry inside the modifier, so it uses the cached measurement rather than
//     re-measuring in a pointer handler.

const CELL = "cell";
const CARD = "card";
const ZONES: readonly string[] = ["zone-left", "zone-mid", "zone-right"];

type Axis = "x" | "y" | "none";

interface Live {
  readonly phase: "idle" | "dragging" | "settling";
  readonly activeId: string | undefined;
  readonly overId: string | undefined;
  readonly delta: Point;
}

function Demo(): JSX.Element {
  const [axis, setAxis] = useState<Axis>("none");
  const [bounded, setBounded] = useState(false);
  const [live, setLive] = useState<Live>({
    phase: "idle",
    activeId: undefined,
    overId: undefined,
    delta: { x: 0, y: 0 },
  });

  const viewport = useRef<HTMLDivElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const stage = useRef<Stage | null>(null);
  const xLane = useRef<Track | null>(null);
  const yLane = useRef<Track | null>(null);
  const target = useRef<Point>({ x: 0, y: 0 });
  const detach = useRef(new Map<string, () => void>());
  /** Registration order, so a controller rebuilt by a toggle re-attaches exactly that set. */
  const registered = useRef("");
  const settings = useRef<{ axis: Axis; bounded: boolean }>({ axis, bounded });
  settings.current = { axis, bounded };

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  const follow = useCallback((delta: Point): void => {
    target.current = { x: delta.x, y: delta.y };
    const x = xLane.current;
    const y = yLane.current;
    const owner = stage.current;
    if (x === null || y === null || owner === null) return;
    x.jump(delta.x);
    y.jump(delta.y);
    owner.flush();
  }, []);

  const release = useCallback((): void => {
    target.current = { x: 0, y: 0 };
    stage.current?.request();
  }, []);

  const publish = useCallback((next: Live): void => {
    setLive((previous) => {
      if (
        previous.phase === next.phase &&
        previous.activeId === next.activeId &&
        previous.overId === next.overId &&
        previous.delta.x === next.delta.x &&
        previous.delta.y === next.delta.y
      ) {
        return previous;
      }
      return next;
    });
  }, []);

  const onEvent = useCallback(
    (event: DragLifecycleEvent): void => {
      const snapshot = event.snapshot;
      switch (event.type) {
        case "start":
        case "move":
        case "over": {
          follow(snapshot.delta);
          // The delta here is the *constrained* one: the sensor emitted what the chain
          // allowed, so the readout is what the collision saw, not what the pointer did.
          publish({
            phase: snapshot.phase,
            activeId: snapshot.activeId,
            overId: snapshot.overId,
            delta: snapshot.delta,
          });
          return;
        }
        case "end": {
          release();
          controller.current?.settle();
          publish({
            phase: "idle",
            activeId: undefined,
            overId: undefined,
            delta: { x: 0, y: 0 },
          });
          return;
        }
        case "cancel": {
          release();
          publish({
            phase: "idle",
            activeId: undefined,
            overId: undefined,
            delta: { x: 0, y: 0 },
          });
          return;
        }
      }
    },
    [follow, publish, release],
  );

  /** The chain the current toggles describe. */
  const chain = (): readonly Modifier[] => {
    const modifiers: Modifier[] = [];
    const lock = settings.current.axis;
    if (lock !== "none") modifiers.push(axisLock(lock));
    if (settings.current.bounded) {
      // restrictTo takes the region as a value, measured by the caller. Reading it from the
      // registry inside the modifier keeps one measurement path: the same cache the drag's
      // collision uses, invalidated on scroll rather than re-measured per pointer sample.
      const clampToCell: Modifier = (state: ModifierState): Point => {
        const registry = space.current;
        const cell = registry?.rectOf(CELL);
        return cell === undefined ? state.point : restrictTo(cell)(state);
      };
      modifiers.push(clampToCell);
    }
    return modifiers;
  };

  // The controller is rebuilt when the chain changes: modifiers are read once, when it is
  // created, and a drag with a different chain is a different drag.
  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
      collision: closestCenter,
      activation: { distance: 3 },
      modifiers: [...chain()],
      onEvent,
    });
    space.current = registry;
    controller.current = drag;
    // The reconcile effect below runs after this one and sees an empty registration, which is
    // what makes a rebuilt controller re-attach the same nodes.
    registered.current = "";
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
    };
  }, [axis, bounded, onEvent]);

  useEffect(() => {
    const registry = space.current;
    const drag = controller.current;
    const element = viewport.current;
    if (registry === null || drag === null || element === null) return;

    // One stage for the card: it is the only thing that moves, and the engine writes it.
    const cardElement = element.querySelector('[data-id="' + CARD + '"]');
    if (cardElement !== null && stage.current === null) {
      const owner = createStage(cardElement, { frame: loop(), name: "modifiers-card" });
      const x = owner.track({
        name: "x",
        role: "transform",
        intent: () => target.current.x,
      });
      const y = owner.track({
        name: "y",
        role: "transform",
        intent: () => target.current.y,
      });
      stage.current = owner;
      xLane.current = x;
      yLane.current = y;
    }

    if (registered.current !== "") return;
    registered.current = "modifiers";
    for (const stop of detach.current.values()) stop();
    detach.current.clear();

    detach.current.set(
      "cell",
      registry.registerDroppable({ id: CELL, element, containerId: CELL }),
    );
    for (const zone of ZONES) {
      const zoneElement = element.querySelector('[data-zone="' + zone + '"]');
      if (zoneElement === null) continue;
      detach.current.set(zone, registry.registerDroppable({ id: zone, element: zoneElement }));
    }
    if (cardElement !== null) {
      const node = { id: CARD, element: cardElement };
      const unregister = registry.registerDraggable(node);
      const stop = drag.attach(node);
      detach.current.set(CARD, () => {
        stop();
        unregister();
      });
    }
    registry.invalidate();
  });

  useEffect(() => {
    return () => {
      stage.current?.dispose();
      stage.current = null;
      xLane.current = null;
      yLane.current = null;
    };
  }, []);

  const axisLabel =
    axis === "none"
      ? "free"
      : axis === "x"
        ? "vertical only (x locked)"
        : "horizontal only (y locked)";
  const readout =
    live.phase === "dragging"
      ? "delta " +
        String(Math.round(live.delta.x)) +
        ", " +
        String(Math.round(live.delta.y)) +
        " · over " +
        String(live.overId ?? "nothing") +
        " · " +
        axisLabel +
        (bounded ? " · bound to the cell" : "")
      : "drag the card · " + axisLabel + (bounded ? " · bound to the cell" : " · free of the cell");

  return (
    <div data-example="dnd-modifiers">
      <div data-slot="bar">
        <div data-slot="group" role="group" aria-label="Axis lock">
          <button
            type="button"
            data-slot="toggle"
            aria-pressed={axis === "none"}
            disabled={live.phase === "dragging"}
            onClick={() => setAxis("none")}
          >
            Free
          </button>
          <button
            type="button"
            data-slot="toggle"
            aria-pressed={axis === "x"}
            disabled={live.phase === "dragging"}
            onClick={() => setAxis("x")}
          >
            x locked
          </button>
          <button
            type="button"
            data-slot="toggle"
            aria-pressed={axis === "y"}
            disabled={live.phase === "dragging"}
            onClick={() => setAxis("y")}
          >
            y locked
          </button>
        </div>
        <button
          type="button"
          data-slot="toggle"
          aria-pressed={bounded}
          disabled={live.phase === "dragging"}
          onClick={() => setBounded((current) => !current)}
        >
          Bound to the cell
        </button>
        <p data-slot="readout">{readout}</p>
      </div>
      <div data-slot="viewport" ref={viewport} data-bounded={bounded ? "" : undefined}>
        <div data-slot="zones">
          {ZONES.map((zone) => (
            <div key={zone} data-slot="zone" data-zone={zone}>
              {zone.slice("zone-".length)}
            </div>
          ))}
        </div>
        <div
          data-slot="dnd-card"
          data-id={CARD}
          data-dragging={live.activeId === CARD ? "" : undefined}
        >
          <span data-slot="card-label">drag</span>
          <span data-slot="card-meta">x / y</span>
        </div>
      </div>
      <p data-slot="note">
        The three bands are droppables: the readout's "over" is the collision resolving after the
        modifier chain, so a locked axis or a bound cell changes which band the drag can reach.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-modifiers",
  group: "dnd",
  title: "Constraints",
  blurb:
    "An axis lock and a cell bound, applied before collision, so the readout shows what the drag is allowed to see.",
  tryThis: [
    "Drag the card around freely: the delta readout follows the pointer",
    "Press x locked and drag diagonally: only the vertical travel survives",
    "Press Bound to the cell and drag past the edge: the card stops at the cell, and the over readout keeps a band",
    "Toggle either while dragging — the buttons disable, because the chain is fixed when the controller is created",
  ],
  uses: ["axisLock", "restrictTo", "createDragController", "Modifier"],
  Component: Demo,
};
