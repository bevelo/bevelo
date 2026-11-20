import { describe, expect, it } from "vite-plus/test";
import { createDragSession } from "../src/session";
import type { DragState } from "../src/session";
import { createKeyboardSensor, createPointerSensor } from "../src/sensors";
import type { DragEvent } from "../src/sensors";
import type { DragItem } from "../src/sortable";
import { sortableStrategy } from "../src/sortable";

const items: readonly DragItem[] = [
  { id: "a", rect: { x: 0, y: 0, width: 100, height: 100 } },
  { id: "b", rect: { x: 0, y: 100, width: 100, height: 100 } },
  { id: "c", rect: { x: 0, y: 200, width: 100, height: 100 } },
];

function pointerSession(options: { sortable?: boolean } = {}) {
  let now = 0;
  const session = createDragSession({
    sensor: createPointerSensor({ clock: { now: () => now } }),
    collision: sortableStrategy("vertical"),
    items,
    sortable: options.sortable ?? true,
  });
  const seen: DragState[] = [];
  session.subscribe((state) => seen.push(state));
  return {
    session,
    seen,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function keyboardSession(options: { sortable?: boolean } = {}) {
  const session = createDragSession({
    sensor: createKeyboardSensor({ clock: { now: () => 0 } }),
    collision: sortableStrategy("vertical"),
    items,
    sortable: options.sortable ?? true,
  });
  const seen: DragState[] = [];
  session.subscribe((state) => seen.push(state));
  return { session, seen };
}

/**
 * A session with no device behind it: the sensor emits exactly the drag event the test
 * dispatches. That is how a test asks the machine about a sequence no pointer produces — a
 * drop from pending, an activate nobody pressed. The machine's rules are the subject here;
 * the sensors have their own suite.
 */
function scriptedSession() {
  const session = createDragSession<undefined, DragEvent>({
    sensor: (_state, event) => ({ state: undefined, emit: [event] }),
    collision: sortableStrategy("vertical"),
    items,
  });
  const seen: DragState[] = [];
  session.subscribe((state) => seen.push(state));
  return { session, seen };
}

describe("drag session", () => {
  it("runs a full pointer drag through pending, dragging and settling", () => {
    const { session, seen } = pointerSession();

    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    expect(session.state.phase).toBe("pending");
    expect(session.state.context.activeId).toBe("b");
    expect(session.state.context.delta).toEqual({ x: 0, y: 0 });
    expect(session.state.context.startedAt).toBe(0);

    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 160 } });
    expect(session.state.phase).toBe("dragging");
    // Activation reports no position of its own: the first move after it carries
    // the whole travel since the press, so nothing collides before then.
    expect(session.state.context.overId).toBeUndefined();

    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.context.delta).toEqual({ x: 0, y: 110 });
    expect(session.state.context.overId).toBe("c");
    expect(session.state.context.order).toEqual(["a", "c", "b"]);

    session.dispatch({ type: "pointerup", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.phase).toBe("settling");
    expect(session.state.context.order).toEqual(["a", "c", "b"]);

    session.settle();
    expect(session.state.phase).toBe("idle");
    expect(session.state.context.activeId).toBeUndefined();
    expect(session.state.context.order).toEqual(["a", "c", "b"]);

    expect(seen.map((state) => state.phase)).toEqual([
      "pending",
      "dragging",
      "dragging",
      "settling",
      "idle",
    ]);
  });

  it("treats a press released before activation as a click", () => {
    const { session } = pointerSession();
    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    session.dispatch({ type: "pointerup", pointerId: 1, at: { x: 50, y: 151 } });
    expect(session.state.phase).toBe("idle");
    expect(session.state.context.order).toEqual(["a", "b", "c"]);
  });

  it("restores the order when the drag is cancelled", () => {
    const { session } = pointerSession();
    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 160 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.context.order).toEqual(["a", "c", "b"]);

    session.dispatch({ type: "pointercancel", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.phase).toBe("idle");
    expect(session.state.context.order).toEqual(["a", "b", "c"]);
    expect(session.state.context.delta).toEqual({ x: 0, y: 0 });
  });

  it("cancels from outside the sensor and forgets the sensor state", () => {
    const { session } = pointerSession();
    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });

    session.cancel();
    expect(session.state.phase).toBe("idle");

    // The sensor was reset to "never seen an event", so a stale pointerup cannot
    // drop anything.
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 300 } });
    expect(session.state.phase).toBe("idle");
    expect(session.state.context.order).toEqual(["a", "b", "c"]);
  });

  it("computes the prospective order only when the session is sortable", () => {
    const { session } = pointerSession({ sortable: false });
    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 160 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.context.overId).toBe("c");
    expect(session.state.context.order).toEqual(["a", "b", "c"]);
  });

  it("runs a keyboard drag through the same machine", () => {
    const { session, seen } = keyboardSession();
    session.dispatch({ type: "keydown", key: " ", id: "a" });
    expect(session.state.phase).toBe("dragging");
    expect(session.state.context.activeId).toBe("a");
    // One keypress is one render even though the sensor emitted two events.
    expect(seen).toHaveLength(1);

    session.dispatch({ type: "keydown", key: "ArrowDown" });
    expect(session.state.context.delta).toEqual({ x: 0, y: 20 });
    // The slot rule asks for the next row's middle, not just any travel: 20 px
    // down has not reached b's centre, so nothing is over yet and nothing moves.
    expect(session.state.context.overId).toBeUndefined();
    expect(session.state.context.order).toEqual(["a", "b", "c"]);

    for (let press = 0; press < 6; press += 1) {
      session.dispatch({ type: "keydown", key: "ArrowDown" });
    }
    // Past b's middle the slot flips and the order follows.
    expect(session.state.context.delta).toEqual({ x: 0, y: 140 });
    expect(session.state.context.overId).toBe("b");
    expect(session.state.context.order).toEqual(["b", "a", "c"]);

    for (let press = 0; press < 3; press += 1) {
      session.dispatch({ type: "keydown", key: "ArrowDown", shiftKey: true });
    }
    expect(session.state.context.delta).toEqual({ x: 0, y: 260 });
    expect(session.state.context.overId).toBe("c");
    expect(session.state.context.order).toEqual(["b", "c", "a"]);

    session.dispatch({ type: "keydown", key: " " });
    expect(session.state.phase).toBe("settling");
  });

  it("re-measures while dragging and recomputes the over id", () => {
    const { session, seen } = pointerSession();
    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 50, y: 150 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 160 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.context.overId).toBe("c");

    // The page scrolled: the rows moved by different amounts, so the same
    // pointer and the same delta now put the active item over another row.
    session.setItems([
      { id: "a", rect: { x: 0, y: 400, width: 100, height: 100 } },
      { id: "b", rect: { x: 0, y: 500, width: 100, height: 100 } },
      { id: "c", rect: { x: 0, y: 100, width: 100, height: 100 } },
    ]);
    expect(session.state.context.overId).toBe("a");
    expect(session.state.context.order).toEqual(["b", "a", "c"]);
    expect(seen.length).toBeGreaterThan(2);
  });

  it("updates the idle order when the measurements change", () => {
    const { session } = pointerSession();
    expect(session.state.context.order).toEqual(["a", "b", "c"]);
    session.setItems([items[2] as DragItem, items[0] as DragItem]);
    expect(session.state.context.order).toEqual(["c", "a"]);
  });

  it("ignores a press on an item it has no rect for", () => {
    const { session } = pointerSession();
    session.dispatch({ type: "pointerdown", id: "missing", pointerId: 1, at: { x: 50, y: 50 } });
    expect(session.state.phase).toBe("idle");
  });

  it("sends a drop from pending home without settling", () => {
    const { session, seen } = scriptedSession();
    session.dispatch({ type: "start", id: "b", atTime: 0 });
    expect(session.state.phase).toBe("pending");

    // A drop before activation is a press that never crossed the threshold: the click
    // survives, and there is no settle to wait for.
    session.dispatch({ type: "drop" });
    expect(session.state.phase).toBe("idle");
    expect(session.state.context.activeId).toBeUndefined();
    expect(seen.map((state) => state.phase)).toEqual(["pending", "idle"]);
  });

  it("ignores a drag event the machine has no use for", () => {
    const { session, seen } = scriptedSession();

    // Nothing is in flight: none of these may move the phase or tell a subscriber about it.
    session.dispatch({ type: "activate" });
    session.dispatch({ type: "move", by: { x: 10, y: 10 } });
    session.dispatch({ type: "drop" });
    session.dispatch({ type: "settle" });
    expect(session.state.phase).toBe("idle");
    expect(seen).toEqual([]);

    // A second start while one is pending is not a second drag either.
    session.dispatch({ type: "start", id: "b", atTime: 0 });
    session.dispatch({ type: "start", id: "c", atTime: 0 });
    expect(session.state.context.activeId).toBe("b");
    expect(seen.map((state) => state.phase)).toEqual(["pending"]);
  });

  it("does not settle a drag that is not settling", () => {
    const { session, seen } = scriptedSession();

    // The host calls settle() when its animation ends, and an animation can end after a
    // cancel. A settle with nothing to settle must not notify, or it would re-render for it.
    session.settle();
    expect(seen).toEqual([]);
    expect(session.state.phase).toBe("idle");

    session.dispatch({ type: "start", id: "b", atTime: 0 });
    session.dispatch({ type: "activate" });
    session.settle();
    expect(session.state.phase).toBe("dragging");
  });

  it("announces an idle re-measure only when the ids change", () => {
    const { session, seen } = scriptedSession();
    const moved: readonly DragItem[] = [
      { id: "a", rect: { x: 0, y: 10, width: 100, height: 100 } },
      { id: "b", rect: { x: 0, y: 110, width: 100, height: 100 } },
      { id: "c", rect: { x: 0, y: 210, width: 100, height: 100 } },
    ];

    // Same ids in the same places: the rects moved, but a host renders the order, not the
    // measurement, so there is nothing to announce.
    session.setItems(moved);
    expect(seen).toEqual([]);
    expect(session.state.context.order).toEqual(["a", "b", "c"]);

    // Same length, different order: that is a change, and is announced once.
    const reordered: readonly DragItem[] = [
      moved[1] as DragItem,
      moved[0] as DragItem,
      moved[2] as DragItem,
    ];
    session.setItems(reordered);
    expect(seen).toHaveLength(1);
    expect(session.state.context.order).toEqual(["b", "a", "c"]);
  });

  it("notifies subscribers until they unsubscribe", () => {
    const { session } = pointerSession();
    const phases: string[] = [];
    const unsubscribe = session.subscribe((state) => phases.push(state.phase));

    session.dispatch({ type: "pointerdown", id: "a", pointerId: 1, at: { x: 50, y: 50 } });
    expect(phases).toEqual(["pending"]);

    unsubscribe();
    session.dispatch({ type: "pointerup", pointerId: 1, at: { x: 50, y: 50 } });
    expect(phases).toEqual(["pending"]);
  });

  it("notifies a listener that a previous listener unsubscribed during the same notification", () => {
    // The bug this pins: iterating the live Set means a listener removed before the loop
    // reaches it is skipped, so the second listener never hears about the state it was
    // subscribed to. The comment said "iterate a snapshot" while the loop iterated the Set.
    const { session } = pointerSession();
    const heard: string[] = [];
    let unsubscribeSecond = (): void => undefined;
    // Subscribed first, so it is visited first and removes the listener after it — the one a
    // live-Set loop would then skip.
    session.subscribe(() => {
      heard.push("first");
      unsubscribeSecond();
    });
    unsubscribeSecond = session.subscribe(() => {
      heard.push("second");
    });

    session.dispatch({ type: "pointerdown", id: "a", pointerId: 1, at: { x: 50, y: 50 } });
    expect(heard).toEqual(["first", "second"]);
  });
});
