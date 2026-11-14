import { describe, expect, it } from "vite-plus/test";
import { createDragSession } from "../src/session";
import type { DragState } from "../src/session";
import { createKeyboardSensor, createPointerSensor } from "../src/sensors";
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
    expect(session.state.context.overId).toBeUndefined();

    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 50, y: 260 } });
    expect(session.state.context.delta).toEqual({ x: 0, y: 100 });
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
    expect(session.state.context.overId).toBe("b");
    expect(session.state.context.order).toEqual(["b", "a", "c"]);

    for (let press = 0; press < 4; press += 1) {
      session.dispatch({ type: "keydown", key: "ArrowDown", shiftKey: true });
    }
    expect(session.state.context.delta).toEqual({ x: 0, y: 180 });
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
});
