import { describe, expect, it } from "vite-plus/test";
import { createDragInputSensor, createKeyboardSensor, createPointerSensor } from "../src/pure/sensors";
import type {
  DragEvent,
  KeyboardSensorEvent,
  KeyboardSensorState,
  PointerSensorEvent,
  PointerSensorOptions,
  PointerSensorState,
} from "../src/pure/sensors";

/**
 * The sensors take a clock, so the harness owns "now" and the tests decide what
 * a held press or an elapsed delay means. No real time is read anywhere here.
 */
function pointerHarness(options: Omit<PointerSensorOptions, "clock"> = {}) {
  let now = 0;
  const sensor = createPointerSensor({ clock: { now: () => now }, ...options });
  let state: PointerSensorState | undefined;
  const send = (event: PointerSensorEvent): readonly DragEvent[] => {
    const result = sensor(state, event);
    state = result.state;
    return result.emit ?? [];
  };
  return {
    send,
    press: (at = { x: 50, y: 50 }, pointerId = 1) =>
      send({ type: "pointerdown", id: "card", pointerId, at }),
    move: (at: { x: number; y: number }, pointerId = 1) =>
      send({ type: "pointermove", pointerId, at }),
    release: (at = { x: 50, y: 50 }, pointerId = 1) =>
      send({ type: "pointerup", pointerId, at }),
    cancelPointer: (at = { x: 50, y: 50 }, pointerId = 1) =>
      send({ type: "pointercancel", pointerId, at }),
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
    state: () => state,
  };
}

function keyboardHarness(options: { step?: number | (() => number); stepLarge?: number | (() => number) } = {}) {
  let now = 0;
  const sensor = createKeyboardSensor({ clock: { now: () => now }, ...options });
  let state: KeyboardSensorState | undefined;
  const send = (event: KeyboardSensorEvent): readonly DragEvent[] => {
    const result = sensor(state, event);
    state = result.state;
    return result.emit ?? [];
  };
  return {
    key: (key: string, extra: { id?: string; shiftKey?: boolean } = {}) =>
      send({ type: "keydown", key, ...extra }),
    advance: (ms: number) => {
      now += ms;
    },
    state: () => state,
  };
}

describe("pointer sensor", () => {
  it("emits start on pointerdown and waits in pressed", () => {
    const harness = pointerHarness();
    const emitted = harness.press();
    expect(emitted).toEqual([{ type: "start", id: "card", atTime: 0 }]);
    expect(harness.state()?.phase).toBe("pressed");
  });

  it("does not activate below the distance threshold", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 });
    expect(harness.move({ x: 3, y: 0 })).toEqual([]);
    expect(harness.state()?.phase).toBe("pressed");
  });

  it("activates once the threshold is crossed", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 });
    expect(harness.move({ x: 4, y: 0 })).toEqual([{ type: "activate" }]);
    expect(harness.state()?.phase).toBe("active");
  });

  it("emits the delta between consecutive moves, measured from the press", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 });
    harness.move({ x: 10, y: 0 });
    // The first move after activation reports the whole travel since the press —
    // the activating sample's 10px belongs to the drag, not to a dead zone.
    expect(harness.move({ x: 15, y: 20 })).toEqual([
      { type: "move", by: { x: 15, y: 20 }, pointer: { x: 15, y: 20 } },
    ]);
    expect(harness.move({ x: 15, y: 25 })).toEqual([
      { type: "move", by: { x: 0, y: 5 }, pointer: { x: 15, y: 25 } },
    ]);
  });

  it("emits drop and returns to idle on release", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 });
    harness.move({ x: 10, y: 0 });
    expect(harness.release({ x: 12, y: 0 })).toEqual([{ type: "drop" }]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("cancels a press that never became a drag", () => {
    const harness = pointerHarness();
    harness.press();
    expect(harness.release()).toEqual([{ type: "cancel", reason: "released" }]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("cancels an active drag on pointercancel", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 });
    harness.move({ x: 10, y: 0 });
    expect(harness.cancelPointer({ x: 10, y: 0 })).toEqual([
      { type: "cancel", reason: "pointercancel" },
    ]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("ignores a second pointer while one owns the drag", () => {
    const harness = pointerHarness();
    harness.press({ x: 0, y: 0 }, 1);
    expect(harness.move({ x: 50, y: 0 }, 2)).toEqual([]);
    expect(harness.state()?.phase).toBe("pressed");
    expect(harness.release({ x: 50, y: 0 }, 2)).toEqual([]);
    expect(harness.state()?.phase).toBe("pressed");
  });

  it("ignores moves before any press", () => {
    const harness = pointerHarness();
    expect(harness.move({ x: 50, y: 50 })).toEqual([]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("holds the delay before activating, measured on the injected clock", () => {
    const harness = pointerHarness({ delayMs: 250 });
    harness.press({ x: 0, y: 0 });
    harness.advance(100);
    expect(harness.move({ x: 1, y: 0 })).toEqual([]);
    expect(harness.state()?.phase).toBe("pressed");
  });

  it("activates on hold alone once the delay has passed", () => {
    const harness = pointerHarness({ delayMs: 250 });
    harness.press({ x: 0, y: 0 });
    harness.advance(250);
    // The reducer has no timer, so the binding ticks it with a move at the held
    // point after the delay; the movement itself is irrelevant here.
    expect(harness.move({ x: 1, y: 0 })).toEqual([{ type: "activate" }]);
    expect(harness.state()?.phase).toBe("active");
  });

  it("abandons a pending long-press when the finger scrolls past the tolerance", () => {
    // The touch configuration the sortables use: no distance activation, the
    // delay is the only route, and tolerance bounds the drift inside it.
    const harness = pointerHarness({
      activationDistance: Number.POSITIVE_INFINITY,
      delayMs: 250,
      delayTolerance: 5,
    });
    harness.press({ x: 0, y: 0 });
    harness.advance(100);
    // A scroll gesture: the finger travels well past the tolerance before the
    // delay completes, so the press is a scroll, not a long-press drag.
    expect(harness.move({ x: 0, y: 20 })).toEqual([{ type: "cancel", reason: "tolerance" }]);
    expect(harness.state()?.phase).toBe("idle");
    // And the gesture stays dead: a later hold cannot resurrect it.
    harness.advance(500);
    expect(harness.move({ x: 0, y: 20 })).toEqual([]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("keeps a pending long-press inside the tolerance", () => {
    const harness = pointerHarness({
      activationDistance: Number.POSITIVE_INFINITY,
      delayMs: 250,
      delayTolerance: 5,
    });
    harness.press({ x: 0, y: 0 });
    harness.advance(100);
    expect(harness.move({ x: 0, y: 4 })).toEqual([]);
    expect(harness.state()?.phase).toBe("pressed");
    harness.advance(200);
    expect(harness.move({ x: 0, y: 4 })).toEqual([{ type: "activate" }]);
    expect(harness.state()?.phase).toBe("active");
  });

  it("honours a custom activation distance", () => {
    const harness = pointerHarness({ activationDistance: 20 });
    harness.press({ x: 0, y: 0 });
    expect(harness.move({ x: 19, y: 0 })).toEqual([]);
    expect(harness.move({ x: 20, y: 0 })).toEqual([{ type: "activate" }]);
  });
});

describe("keyboard sensor", () => {
  it("starts and activates on Space when an item is focused", () => {
    const harness = keyboardHarness();
    const emitted = harness.key(" ", { id: "card" });
    expect(emitted).toEqual([
      { type: "start", id: "card", atTime: 0 },
      { type: "activate" },
    ]);
    expect(harness.state()?.phase).toBe("active");
  });

  it("starts on Enter too", () => {
    const harness = keyboardHarness();
    expect(harness.key("Enter", { id: "card" })).toHaveLength(2);
  });

  it("moves by one step per arrow", () => {
    const harness = keyboardHarness({ step: 20 });
    harness.key(" ", { id: "card" });
    expect(harness.key("ArrowDown")).toEqual([{ type: "move", by: { x: 0, y: 20 } }]);
    expect(harness.key("ArrowLeft")).toEqual([{ type: "move", by: { x: -20, y: 0 } }]);
  });

  it("reads a measured step on every arrow", () => {
    let pitch = 20;
    const harness = keyboardHarness({ step: () => pitch, stepLarge: () => pitch * 2 });
    harness.key(" ", { id: "card" });
    expect(harness.key("ArrowDown")).toEqual([{ type: "move", by: { x: 0, y: 20 } }]);
    pitch = 100;
    expect(harness.key("ArrowDown")).toEqual([{ type: "move", by: { x: 0, y: 100 } }]);
    expect(harness.key("ArrowDown", { shiftKey: true })).toEqual([{ type: "move", by: { x: 0, y: 200 } }]);
  });

  it("uses the large step with Shift", () => {
    const harness = keyboardHarness({ step: 20, stepLarge: 40 });
    harness.key(" ", { id: "card" });
    expect(harness.key("ArrowUp", { shiftKey: true })).toEqual([{ type: "move", by: { x: 0, y: -40 } }]);
    expect(harness.key("ArrowRight", { shiftKey: true })).toEqual([{ type: "move", by: { x: 40, y: 0 } }]);
  });

  it("drops on Space and cancels on Escape", () => {
    const first = keyboardHarness();
    first.key(" ", { id: "card" });
    expect(first.key(" ")).toEqual([{ type: "drop" }]);
    expect(first.state()?.phase).toBe("idle");

    const second = keyboardHarness();
    second.key(" ", { id: "card" });
    expect(second.key("Escape")).toEqual([{ type: "cancel", reason: "escape" }]);
    expect(second.state()?.phase).toBe("idle");
  });

  it("ignores arrows before a drag and start keys without an item", () => {
    const harness = keyboardHarness();
    expect(harness.key("ArrowDown")).toEqual([]);
    expect(harness.key(" ", {})).toEqual([]);
    expect(harness.state()?.phase).toBe("idle");
  });

  it("ignores keys it does not handle", () => {
    const harness = keyboardHarness();
    harness.key(" ", { id: "card" });
    expect(harness.key("a")).toEqual([]);
    expect(harness.key("Tab")).toEqual([]);
    expect(harness.state()?.phase).toBe("active");
  });
});

describe("createDragInputSensor", () => {
  it("routes pointer and keyboard channels through one state envelope", () => {
    const sensor = createDragInputSensor({
      activation: () => ({ distance: 4, delayMs: 0 }),
      keyboardStep: () => 10,
    });
    sensor.setTime(100);
    let result = sensor.reducer(undefined, {
      channel: "pointer",
      event: { type: "pointerdown", id: "a", pointerId: 1, at: { x: 0, y: 0 } },
    });
    expect(result.state.pointer?.phase).toBe("pressed");
    result = sensor.reducer(result.state, {
      channel: "keyboard",
      event: { type: "keydown", id: "a", key: " " },
    });
    expect(result.state.keyboard).toBeDefined();
    expect(result.state.pointer?.phase).toBe("pressed");
  });

  it("re-reads activation options and uses the default large keyboard step", () => {
    let distance = 100;
    const sensor = createDragInputSensor({
      activation: () => ({ distance, delayMs: 0 }),
      keyboardStep: () => 7,
    });
    sensor.setTime(0);
    let result = sensor.reducer(undefined, {
      channel: "pointer",
      event: { type: "pointerdown", id: "a", pointerId: 1, at: { x: 0, y: 0 } },
    });
    result = sensor.reducer(result.state, {
      channel: "pointer",
      event: { type: "pointermove", pointerId: 1, at: { x: 20, y: 0 } },
    });
    expect(result.state.pointer?.phase).toBe("pressed");
    distance = 4;
    result = sensor.reducer(result.state, {
      channel: "pointer",
      event: { type: "pointermove", pointerId: 1, at: { x: 21, y: 0 } },
    });
    expect(result.state.pointer?.phase).toBe("active");

    result = sensor.reducer(result.state, {
      channel: "keyboard",
      event: { type: "keydown", id: "a", key: " " },
    });
    const moved = sensor.reducer(result.state, {
      channel: "keyboard",
      event: { type: "keydown", key: "ArrowRight", shiftKey: true },
    });
    expect(moved.emit).toEqual([{ type: "move", by: { x: 14, y: 0 } }]);
  });
});
