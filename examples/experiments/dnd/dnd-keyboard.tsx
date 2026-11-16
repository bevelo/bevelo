import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  announceDrag,
  createDragSpace,
  createKeyboardSensor,
  moveWithin,
  reorder,
  systemClock,
} from "@ui-kit/dnd";
import type {
  DragEvent,
  DragSpace,
  KeyboardSensorEvent,
  KeyboardSensorState,
  PlanEntry,
  Rect,
  SensorReducer,
} from "@ui-kit/dnd";
import { createStage } from "@ui-kit/motion";
import type { Stage, Track } from "@ui-kit/motion";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import type { Experiment } from "../types";

// Drag with the keyboard.
//
// The engine has two halves that fit this and one gap that does not. The pure half is exactly
// what a keyboard drag needs: createKeyboardSensor normalises Space / arrows / Escape / Space
// into the same start, move, drop and cancel the pointer emits, and reorder + moveWithin
// answer "what order results" and "how far does each row travel" from measured rects.
//
// The gap is the live half: the controller's only input is the runtime pointer tracker, so a
// keyboard drag is driven by the host. That is what this example shows — the host holds the
// keyboard gesture in one piece of state and applies the same plan machinery the pointer
// examples use, through the same per-row stages. The announcement is the engine's too:
// announceDrag writes the platform's live region, and the page shows that same text so a
// sighted reader sees what a screen reader would hear.

const SEED: readonly string[] = [
  "Signal store",
  "Frame loop",
  "Rect cache",
  "Pointer tracker",
  "Style writer",
  "Frame beats",
];

interface RowRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

/** One keyboard lift: the order it shows, the slot it is on, and the layout it started from. */
interface Lift {
  readonly id: string;
  readonly index: number;
  readonly order: readonly string[];
  readonly rects: readonly Rect[];
}

/** The gap between two rows, read from the rects the lift measured. */
function pitchOf(rects: readonly Rect[]): number {
  for (let index = 1; index < rects.length; index += 1) {
    const previous = rects[index - 1];
    const current = rects[index];
    if (previous !== undefined && current !== undefined) {
      const gap = Math.abs(current.y - previous.y);
      if (gap > 1) return gap;
    }
  }
  const first = rects[0];
  return first === undefined ? 40 : first.height + 8;
}

function Demo(): JSX.Element {
  const [items, setItems] = useState<readonly string[]>(SEED);
  const [focused, setFocused] = useState<string>(SEED[0] ?? "");
  const [lifted, setLifted] = useState<Lift | null>(null);

  const list = useRef<HTMLUListElement | null>(null);
  const announce = useRef<HTMLParagraphElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const rigs = useRef(new Map<string, RowRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const registered = useRef("");
  /** The sensor is built per lift, because its step is the row pitch measured then. */
  const sensor = useRef<SensorReducer<KeyboardSensorState, KeyboardSensorEvent> | null>(null);
  const sensorState = useRef<KeyboardSensorState | undefined>(undefined);
  /** The lift the handler reads: state re-renders, but a keydown handler must not be stale. */
  const liftRef = useRef<Lift | null>(null);
  const itemsRef = useRef<readonly string[]>(items);
  itemsRef.current = items;
  const focusedRef = useRef<string>(focused);
  focusedRef.current = focused;

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  /** Writes the announcement where a screen reader and the page both read it. */
  const say = useCallback((message: string): void => {
    const element = announce.current;
    if (element !== null) announceDrag(element, message);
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

  /** The measurement a lift made, held until the sensor's start event turns it into a lift. */
  const measured = useRef<{ id: string; index: number; rects: readonly Rect[] } | null>(null);

  /** What the sensor's start event means to the host: the row is up, and the layout is frozen. */
  const startLift = useCallback((): void => {
    const pending = measured.current;
    if (pending === null) return;
    const ids = itemsRef.current;
    const next: Lift = { id: pending.id, index: pending.index, order: [...ids], rects: pending.rects };
    liftRef.current = next;
    setLifted(next);
    say(
      pending.id +
        " lifted. Position " +
        String(pending.index + 1) +
        " of " +
        String(ids.length) +
        ". Use the arrow keys to move, Space to drop, Escape to cancel.",
    );
  }, [say]);

  /** Commits the lift's order; the rows go home without travel because the layout is moving. */
  const drop = useCallback((): void => {
    const current = liftRef.current;
    if (current === null) return;
    liftRef.current = null;
    sensor.current = null;
    sensorState.current = undefined;
    setLifted(null);
    setItems([...current.order]);
    snapHome();
    say(
      current.id +
        " dropped at position " +
        String(current.index + 1) +
        " of " +
        String(current.order.length) +
        ".",
    );
  }, [say, snapHome]);

  const cancel = useCallback((): void => {
    const current = liftRef.current;
    if (current === null) return;
    liftRef.current = null;
    sensor.current = null;
    sensorState.current = undefined;
    setLifted(null);
    releaseHome();
    // The row never moved in the DOM, so its real position is the one the host renders —
    // not the prospective index the lift was showing when it was cancelled.
    const settled = itemsRef.current.indexOf(current.id) + 1;
    say("Reordering cancelled. " + current.id + " stays at position " + String(settled) + ".");
  }, [releaseHome, say]);

  /** One arrow: the order from reorder, the offsets from moveWithin, both pure. */
  const step = useCallback(
    (direction: -1 | 1): void => {
      const current = liftRef.current;
      if (current === null) return;
      const to = current.index + direction;
      if (to < 0 || to >= current.order.length) return;
      const nextOrder = reorder(current.order, current.index, to);
      const move = moveWithin(current.rects, current.index, to);
      if (move === undefined) return;
      const next = new Map<string, PlanEntry>();
      for (const offset of [move.moved, ...move.displaced]) {
        const id = current.order[offset.from];
        if (id !== undefined) next.set(id, { x: offset.dx, y: offset.dy });
      }
      targets.current = next;
      for (const rig of rigs.current.values()) rig.stage.request();
      const updated: Lift = { ...current, index: to, order: nextOrder };
      liftRef.current = updated;
      setLifted(updated);
      say(current.id + " moved to position " + String(to + 1) + " of " + String(nextOrder.length) + ".");
    },
    [say],
  );

  /** Feeds one key to the sensor and applies whatever it emitted. */
  const feed = useCallback(
    (event: KeyboardSensorEvent): void => {
      const current = sensor.current;
      if (current === null) return;
      const result = current(sensorState.current, event);
      sensorState.current = result.state;
      for (const emitted of result.emit ?? []) {
        switch (emitted.type) {
          case "move": {
            const direction = emitted.by.y > 0 ? 1 : emitted.by.y < 0 ? -1 : 0;
            if (direction !== 0) step(direction);
            return;
          }
          case "drop":
            drop();
            return;
          case "cancel":
            cancel();
            return;
          case "start":
            startLift();
            return;
          case "activate":
          case "settle":
            return;
        }
      }
    },
    [cancel, drop, startLift, step],
  );

  /**
   * Begins a lift: measure the layout once, build the sensor with the row pitch, then feed it
   * the activating key. The lift has to go *through* the sensor — a lift that set the state by
   * hand would leave the sensor idle, and the arrows below would have nothing to move.
   */
  const beginLift = useCallback(
    (id: string): void => {
      const registry = space.current;
      if (registry === null) return;
      const ids = itemsRef.current;
      const index = ids.indexOf(id);
      if (index < 0) return;
      // A lift is a layout question: drop the cached rects first, so a row that moved since
      // the last measure is not planned against a slot it no longer holds.
      registry.invalidate();
      const rects: Rect[] = [];
      for (const itemId of ids) {
        const rect = registry.rectOf(itemId);
        if (rect === undefined) return;
        rects.push(rect);
      }
      // The sensor's step is the measured row pitch, so one arrow press is exactly one slot.
      // Rejected alternative: a fixed step in pixels, which then needs a second threshold to
      // decide when accumulated travel becomes a slot.
      measured.current = { id, index, rects };
      sensor.current = createKeyboardSensor({ clock: systemClock, step: Math.round(pitchOf(rects)) });
      sensorState.current = undefined;
      feed({ type: "keydown", key: " ", id });
    },
    [feed],
  );

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLUListElement>): void => {
      const key = event.key;
      if (sensor.current !== null) {
        // A lifted row owns Space, Enter, Escape and the arrows, so the page must not scroll
        // or activate anything else while the drag is in flight.
        if (key === " " || key === "Enter" || key === "Escape" || key.startsWith("Arrow")) {
          event.preventDefault();
        }
        feed({ type: "keydown", key, shiftKey: event.shiftKey });
        return;
      }
      const ids = itemsRef.current;
      if (ids.length === 0) return;
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        const index = ids.indexOf(focusedRef.current);
        const nextIndex = Math.min(Math.max(index + (key === "ArrowDown" ? 1 : -1), 0), ids.length - 1);
        const next = ids[nextIndex];
        if (next === undefined || next === focusedRef.current) return;
        setFocused(next);
        const row = list.current?.querySelector('[data-id="' + next + '"]');
        if (row instanceof HTMLElement) row.focus();
        return;
      }
      if (key === " " || key === "Enter") {
        event.preventDefault();
        const id = focusedRef.current;
        if (ids.includes(id)) beginLift(id);
      }
    },
    [beginLift, feed],
  );

  const detach = useRef(new Map<string, () => void>());

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    space.current = registry;
    return () => {
      space.current = null;
      for (const stop of detach.current.values()) stop();
      detach.current.clear();
      registered.current = "";
      sensor.current = null;
      sensorState.current = undefined;
      liftRef.current = null;
      registry.dispose();
      loopFrame.dispose();
      frame.current = null;
      for (const rig of rigs.current.values()) rig.stage.dispose();
      rigs.current.clear();
    };
  }, []);

  useEffect(() => {
    const registry = space.current;
    const element = list.current;
    if (registry === null || element === null) return;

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
      const stage = createStage(row, { frame: loop(), name: "keyboard:" + id });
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

    // The keyboard path has no controller to attach to, but it still needs the registry: it
    // is what measures the rects reorder and moveWithin work from, and it measures them with
    // ignoreTransform so a row mid-animation still reports its layout slot.
    const signature = items.join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const id of items) {
      const row = elements.get(id);
      if (row === undefined) continue;
      detach.current.set(id, registry.registerDraggable({ id, element: row }));
    }
    registered.current = signature;
    registry.invalidate();
  });

  const shownOrder = lifted === null ? items : lifted.order;
  const readout =
    lifted === null
      ? "focus a row, then press Space to lift it"
      : "lifted " + lifted.id + " · position " + String(lifted.index + 1) + " of " + String(lifted.order.length);

  return (
    <div data-example="dnd-keyboard">
      <p data-slot="readout">{readout}</p>
      <ul data-slot="dnd-list" ref={list} onKeyDown={onKeyDown} aria-label="Reorderable list">
        {items.map((id) => (
          <li
            key={id}
            data-id={id}
            data-slot="dnd-row"
            data-lifted={lifted !== null && lifted.id === id ? "" : undefined}
            tabIndex={focused === id ? 0 : -1}
            onFocus={() => setFocused(id)}
          >
            <span data-slot="dnd-grip" aria-hidden="true">
              ⠿
            </span>
            <span data-slot="dnd-label">{id}</span>
            <span data-slot="slot-number">{shownOrder.indexOf(id) + 1}</span>
          </li>
        ))}
      </ul>
      <p data-slot="keys">Space or Enter lifts · arrows move · Space or Enter drops · Escape cancels</p>
      {/* The engine's announcement sink: announceDrag writes this live region, and the page
          shows the same text, so a reader sees what a screen reader would hear. */}
      <p data-slot="announce" ref={announce} aria-live="polite" />
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-keyboard",
  group: "dnd",
  title: "Drag with the keyboard",
  blurb:
    "Focus a row, Space lifts it, arrows move it one slot, Space drops it — with the announcement shown on the page.",
  tryThis: [
    "Tab into the list, then press Space on a row",
    "Press ArrowDown twice: the row moves on the plan's springs and the announcement counts the slots",
    "Press Escape: the row springs back and the announcement says it was cancelled",
    "Lift again and press Space to drop: the order is committed",
  ],
  uses: ["createKeyboardSensor", "reorder", "moveWithin", "announceDrag"],
  Component: Demo,
};
