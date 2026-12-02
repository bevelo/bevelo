import { describe, expect, it } from "vite-plus/test";
import { createGestureRecognizer, recognize } from "../src/pure/gestures";
import type { GestureEvent, GestureOptions, GestureResult } from "../src/pure/gestures";

/**
 * The recogniser never reads a clock: every event carries its own time, so the
 * harness owns "now" and each test decides what a held press or a fast flick is.
 * Nothing here waits for real time, which also means a slow machine cannot turn
 * a tap into a long press.
 */
function gestureHarness(options: GestureOptions = {}) {
  const recognizer = createGestureRecognizer(options);
  const results: GestureResult[] = [];
  const send = (event: GestureEvent): GestureResult | undefined => {
    const result = recognizer.handle(event);
    if (result !== undefined) results.push(result);
    return result;
  };
  const only = (): GestureResult => {
    expect(results).toHaveLength(1);
    return results[0]!;
  };
  return {
    send,
    results,
    only,
    active: () => recognizer.active(),
    reset: () => recognizer.reset(),
  };
}

const down = (pointerId: number, x: number, y: number, time: number): GestureEvent => ({
  type: "down",
  pointerId,
  x,
  y,
  time,
});
const move = (pointerId: number, x: number, y: number, time: number): GestureEvent => ({
  type: "move",
  pointerId,
  x,
  y,
  time,
});
const up = (pointerId: number, x: number, y: number, time: number): GestureEvent => ({
  type: "up",
  pointerId,
  x,
  y,
  time,
});
const cancel = (pointerId: number, x: number, y: number, time: number): GestureEvent => ({
  type: "cancel",
  pointerId,
  x,
  y,
  time,
});

/** A gesture that starts at the origin, moves to (dx, dy) and lifts there. */
function swipeResult(dx: number, dy: number, options: GestureOptions = {}): GestureResult {
  const harness = gestureHarness(options);
  harness.send(down(1, 0, 0, 0));
  harness.send(move(1, dx, dy, 500));
  const result = harness.send(up(1, dx, dy, 500));
  expect(result).toBeDefined();
  return result!;
}

describe("tap", () => {
  it("reports a tap on up when the press is short and still", () => {
    const harness = gestureHarness();
    expect(harness.send(down(1, 100, 100, 0))).toBeUndefined();
    expect(harness.send(move(1, 100, 100, 120))).toBeUndefined();
    expect(harness.send(up(1, 100, 100, 200))).toEqual({
      kind: "tap",
      start: { x: 100, y: 100 },
      end: { x: 100, y: 100 },
      delta: { x: 0, y: 0 },
      distance: 0,
      velocity: { x: 0, y: 0 },
      durationMs: 200,
    });
    expect(harness.active()).toBe(false);
  });

  it("keeps a press that drifts inside the slop a tap", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 7, 0, 50));
    const result = harness.send(up(1, 7, 0, 60))!;
    expect(result.kind).toBe("tap");
    expect(result.distance).toBe(7);
    expect(result.velocity.x).toBeCloseTo(7 / 60);
  });

  it("treats travel exactly at the tap slop as a tap", () => {
    const harness = gestureHarness({ tapSlop: 8 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 8, 0, 50));
    const result = harness.send(up(1, 8, 0, 60))!;
    expect(result.kind).toBe("tap");
    expect(result.distance).toBe(8);
  });

  it("stops being a tap one pixel past the slop", () => {
    const harness = gestureHarness({ tapSlop: 8 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 9, 0, 50));
    const result = harness.send(up(1, 9, 0, 60))!;
    expect(result.kind).toBe("drag");
  });

  it("lets a second pointer cancel the pending tap", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 60, 0, 40));
    const result = harness.send(up(1, 0, 0, 60))!;
    expect(result.kind).toBe("pinch");
    expect(harness.results).toHaveLength(1);
  });
});

describe("long press", () => {
  it("treats a press of exactly longPressMs as a long press, not a tap", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 10, 10, 0));
    const result = harness.send(up(1, 10, 10, 300))!;
    expect(result.kind).toBe("long-press");
    expect(result.durationMs).toBe(300);

    const shorter = gestureHarness({ longPressMs: 300 });
    shorter.send(down(1, 10, 10, 0));
    expect(shorter.send(up(1, 10, 10, 299))!.kind).toBe("tap");
  });

  it("reports once on the first move after the threshold", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 20, 20, 0));
    expect(harness.send(move(1, 20, 20, 200))).toBeUndefined();
    const result = harness.send(move(1, 21, 20, 300))!;
    expect(result.kind).toBe("long-press");
    expect(result.end).toEqual({ x: 21, y: 20 });
    expect(result.durationMs).toBe(300);
    expect(harness.active()).toBe(true);
    // Reported once: further moves and the release stay silent, but the pointer
    // is still down, so active() must keep telling the truth.
    expect(harness.send(move(1, 80, 20, 350))).toBeUndefined();
    expect(harness.send(up(1, 80, 20, 400))).toBeUndefined();
    expect(harness.results).toHaveLength(1);
    expect(harness.active()).toBe(false);
  });

  it("reports on up when no move arrives after the threshold", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 0, 0, 0));
    const result = harness.send(up(1, 0, 0, 450))!;
    expect(result.kind).toBe("long-press");
    expect(result.durationMs).toBe(450);
  });

  it("tolerates drift inside the slop before the threshold", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 4, 0, 100));
    const result = harness.send(move(1, 5, 0, 320))!;
    expect(result.kind).toBe("long-press");
    expect(result.end).toEqual({ x: 5, y: 0 });
  });

  it("is not a long press once the press has moved beyond the slop", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 0, 0, 0));
    expect(harness.send(move(1, 40, 0, 350))).toBeUndefined();
    const result = harness.send(up(1, 40, 0, 360))!;
    expect(result.kind).toBe("swipe");
    expect(result.direction).toBe("right");
  });

  it("turns into a pinch when a second pointer joins while held", () => {
    const harness = gestureHarness({ longPressMs: 300 });
    harness.send(down(1, 0, 0, 0));
    expect(harness.send(move(1, 0, 0, 200))).toBeUndefined();
    harness.send(down(2, 100, 0, 250));
    const result = harness.send(up(2, 100, 0, 300))!;
    expect(result.kind).toBe("pinch");
    expect(result.durationMs).toBe(50);
  });
});

describe("swipe", () => {
  it("reports a swipe with a direction past swipeDistance", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 60, 0, 500));
    const result = harness.send(up(1, 60, 0, 500))!;
    expect(result.kind).toBe("swipe");
    expect(result.direction).toBe("right");
    expect(result.start).toEqual({ x: 0, y: 0 });
    expect(result.end).toEqual({ x: 60, y: 0 });
    expect(result.delta).toEqual({ x: 60, y: 0 });
    expect(result.distance).toBe(60);
    expect(result.durationMs).toBe(500);
    expect(result.velocity.x).toBeCloseTo(0.12);
  });

  it("treats travel exactly at swipeDistance as a swipe", () => {
    const harness = gestureHarness({ swipeDistance: 24, swipeVelocity: 0.5 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 24, 0, 400));
    const result = harness.send(up(1, 24, 0, 400))!;
    expect(result.kind).toBe("swipe");
    expect(result.direction).toBe("right");
  });

  it("reports a short, fast move as a swipe from velocity alone", () => {
    const harness = gestureHarness({ swipeDistance: 24, swipeVelocity: 0.5 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 10, 0, 16));
    const result = harness.send(up(1, 10, 0, 16))!;
    expect(result.kind).toBe("swipe");
    expect(result.distance).toBe(10);
    expect(result.velocity).toEqual({ x: 0.625, y: 0 });
  });

  it("treats velocity exactly at the threshold as not fast enough", () => {
    const harness = gestureHarness({ swipeVelocity: 0.5 });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 10, 0, 20));
    const result = harness.send(up(1, 10, 0, 20))!;
    expect(result.kind).toBe("drag");
    expect(result.velocity.x).toBe(0.5);
  });

  it("takes the direction from the dominant axis", () => {
    expect(swipeResult(30, 10).direction).toBe("right");
    expect(swipeResult(-30, 10).direction).toBe("left");
    expect(swipeResult(10, 30).direction).toBe("down");
    expect(swipeResult(10, -30).direction).toBe("up");
  });

  it("breaks a tie between the axes horizontally", () => {
    expect(swipeResult(30, 30).direction).toBe("right");
    expect(swipeResult(-30, 30).direction).toBe("left");
  });

  it("reports every direction by default", () => {
    for (const direction of ["left", "right", "up", "down"] as const) {
      const harness = gestureHarness();
      harness.send(down(1, 0, 0, 0));
      const dx = direction === "left" ? -40 : direction === "right" ? 40 : 0;
      const dy = direction === "up" ? -40 : direction === "down" ? 40 : 0;
      harness.send(move(1, dx, dy, 500));
      expect(harness.send(up(1, dx, dy, 500))!.direction).toBe(direction);
    }
  });

  it("reports nothing for a swipe whose direction the axes filter excludes", () => {
    const harness = gestureHarness({ axes: ["left"] });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 500));
    expect(harness.send(up(1, 40, 0, 500))).toBeUndefined();
    // Filtered out means "not reported", not "demoted to a drag".
    expect(harness.results).toEqual([]);
    expect(harness.active()).toBe(false);
  });

  it("reports a swipe whose direction the axes filter allows", () => {
    const harness = gestureHarness({ axes: ["right"] });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 500));
    const result = harness.send(up(1, 40, 0, 500))!;
    expect(result.kind).toBe("swipe");
    expect(result.direction).toBe("right");
  });

  it("reports nothing for any swipe when the axes filter is empty", () => {
    const harness = gestureHarness({ axes: [] });
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 500));
    expect(harness.send(up(1, 40, 0, 500))).toBeUndefined();
  });
});

describe("drag", () => {
  it("reports a drag beyond the slop but under both swipe thresholds", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 12, 0, 100));
    const result = harness.send(up(1, 12, 0, 200))!;
    expect(result).toMatchObject({
      kind: "drag",
      start: { x: 0, y: 0 },
      end: { x: 12, y: 0 },
      distance: 12,
      durationMs: 200,
    });
    expect(result.velocity.x).toBeCloseTo(0.06);
    expect("direction" in result).toBe(false);
    expect("scale" in result).toBe(false);
  });

  it("reports a drag when the pointer wanders far but returns to the start", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 30, 0, 100));
    harness.send(move(1, 0, 0, 400));
    const result = harness.send(up(1, 0, 0, 500))!;
    expect(result.kind).toBe("drag");
    expect(result.distance).toBe(0);
    expect(result.direction).toBeUndefined();
  });
});

describe("pinch", () => {
  it("reports a pinch on the first up, scaled from the initial span", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 100, 0, 50));
    harness.send(move(2, 200, 0, 100));
    const result = harness.send(up(2, 200, 0, 150))!;
    expect(result.kind).toBe("pinch");
    expect(result.start).toEqual({ x: 50, y: 0 });
    expect(result.end).toEqual({ x: 100, y: 0 });
    expect(result.delta).toEqual({ x: 50, y: 0 });
    expect(result.distance).toBe(50);
    expect(result.scale).toBe(2);
    expect(result.durationMs).toBe(100);
    expect(result.velocity).toEqual({ x: 0.5, y: 0 });
    expect(result.direction).toBeUndefined();
  });

  it("scales a pinch in below one", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 100, 0, 0));
    harness.send(move(2, 40, 0, 50));
    const result = harness.send(up(2, 40, 0, 80))!;
    expect(result.kind).toBe("pinch");
    expect(result.scale).toBe(0.4);
    expect(result.delta).toEqual({ x: -30, y: 0 });
    expect(result.velocity.x).toBe(-0.375);
  });

  it("ends when the first pointer lifts and ignores the one that remains", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 100, 0, 0));
    const result = harness.send(up(1, 0, 0, 100))!;
    expect(result.kind).toBe("pinch");
    expect(result.scale).toBe(1);
    expect(harness.active()).toBe(true);
    expect(harness.send(move(2, 300, 0, 150))).toBeUndefined();
    expect(harness.send(up(2, 300, 0, 200))).toBeUndefined();
    expect(harness.results).toHaveLength(1);
    expect(harness.active()).toBe(false);
  });

  it("treats two pointers on the same pixel as scale 1", () => {
    const harness = gestureHarness();
    harness.send(down(1, 50, 50, 0));
    harness.send(down(2, 50, 50, 10));
    const result = harness.send(up(2, 50, 50, 20))!;
    expect(result.kind).toBe("pinch");
    expect(result.scale).toBe(1);
    expect(result.start).toEqual({ x: 50, y: 50 });
    expect(result.end).toEqual({ x: 50, y: 50 });
  });

  it("ignores a third pointer for the pinch geometry", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 100, 0, 0));
    harness.send(down(3, 300, 0, 10));
    expect(harness.send(up(3, 300, 0, 20))).toBeUndefined();
    const result = harness.send(up(2, 100, 0, 30))!;
    expect(result.kind).toBe("pinch");
    expect(result.scale).toBe(1);
    expect(result.start).toEqual({ x: 50, y: 0 });
  });
});

describe("cancel", () => {
  it("clears the gesture and reports nothing", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 100));
    expect(harness.send(cancel(1, 40, 0, 120))).toBeUndefined();
    expect(harness.active()).toBe(false);
    expect(harness.results).toEqual([]);
  });

  it("lets the next press start from scratch after a cancel", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 100));
    harness.send(cancel(1, 40, 0, 120));
    harness.send(down(1, 10, 10, 200));
    const result = harness.send(up(1, 10, 10, 250))!;
    expect(result.kind).toBe("tap");
    expect(result.start).toEqual({ x: 10, y: 10 });
    expect(result.durationMs).toBe(50);
  });

  it("clears a pinch in progress", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(down(2, 100, 0, 20));
    expect(harness.send(cancel(1, 0, 0, 40))).toBeUndefined();
    expect(harness.active()).toBe(false);
    expect(harness.results).toEqual([]);
  });
});

describe("recognizer lifecycle", () => {
  it("reports whether a pointer is down", () => {
    const harness = gestureHarness();
    expect(harness.active()).toBe(false);
    harness.send(down(1, 0, 0, 0));
    expect(harness.active()).toBe(true);
    harness.send(move(1, 5, 0, 10));
    expect(harness.active()).toBe(true);
    harness.send(up(1, 5, 0, 20));
    expect(harness.active()).toBe(false);
  });

  it("stays undefined while a gesture is still running", () => {
    const harness = gestureHarness();
    expect(harness.send(down(1, 0, 0, 0))).toBeUndefined();
    expect(harness.send(move(1, 20, 0, 50))).toBeUndefined();
    expect(harness.send(move(1, 40, 0, 100))).toBeUndefined();
    expect(harness.results).toEqual([]);
    expect(harness.send(up(1, 40, 0, 120))!.kind).toBe("swipe");
  });

  it("abandons the gesture in progress on reset", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(move(1, 40, 0, 100));
    harness.reset();
    expect(harness.active()).toBe(false);
    expect(harness.send(up(1, 40, 0, 200))).toBeUndefined();
    expect(harness.results).toEqual([]);
  });

  it("ignores events for pointers it never saw go down", () => {
    const harness = gestureHarness();
    expect(harness.send(move(7, 10, 10, 10))).toBeUndefined();
    expect(harness.send(up(7, 10, 10, 20))).toBeUndefined();
    expect(harness.active()).toBe(false);
  });

  it("recognises consecutive gestures independently", () => {
    const harness = gestureHarness();
    harness.send(down(1, 0, 0, 0));
    harness.send(up(1, 0, 0, 100));
    harness.send(down(1, 100, 0, 200));
    harness.send(move(1, 150, 0, 300));
    harness.send(up(1, 150, 0, 400));
    expect(harness.results.map((result) => result.kind)).toEqual(["tap", "swipe"]);
    expect(harness.results[1]!.start).toEqual({ x: 100, y: 0 });
  });

  it("does not start a pinch from the pointers hint alone", () => {
    const harness = gestureHarness();
    harness.send({ type: "down", pointerId: 1, x: 0, y: 0, time: 0, pointers: 1 });
    harness.send({ type: "move", pointerId: 1, x: 10, y: 0, time: 100, pointers: 2 });
    const result = harness.send({ type: "up", pointerId: 1, x: 10, y: 0, time: 200, pointers: 1 })!;
    expect(result.kind).toBe("drag");
  });
});

describe("recognize", () => {
  const replay: readonly GestureEvent[] = [
    // tap
    down(1, 0, 0, 0),
    move(1, 3, 0, 50),
    up(1, 3, 0, 80),
    // swipe right
    down(1, 0, 0, 200),
    move(1, 60, 0, 260),
    up(1, 60, 0, 300),
    // drag that wanders and comes back
    down(1, 0, 0, 400),
    move(1, 40, 0, 500),
    move(1, 0, 0, 1200),
    up(1, 0, 0, 1300),
    // long press, reported on the move after the threshold
    down(1, 10, 10, 2000),
    move(1, 10, 10, 2350),
    up(1, 10, 10, 2400),
    // pinch
    down(1, 0, 0, 3000),
    down(2, 100, 0, 3050),
    move(2, 200, 0, 3100),
    up(2, 200, 0, 3150),
  ];

  it("replays a whole list into the same results as the incremental path", () => {
    const harness = gestureHarness();
    for (const event of replay) harness.send(event);
    expect(harness.results.map((result) => result.kind)).toEqual([
      "tap",
      "swipe",
      "drag",
      "long-press",
      "pinch",
    ]);
    expect(recognize(replay)).toEqual(harness.results);
  });

  it("returns nothing for an empty list or a cancelled gesture", () => {
    expect(recognize([])).toEqual([]);
    expect(recognize([down(1, 0, 0, 0), cancel(1, 0, 0, 10)])).toEqual([]);
  });

  it("applies the options while replaying", () => {
    const events: readonly GestureEvent[] = [down(1, 0, 0, 0), move(1, 40, 0, 500), up(1, 40, 0, 500)];
    expect(recognize(events, { axes: ["left"] })).toEqual([]);
    expect(recognize(events, { axes: ["right"] })).toHaveLength(1);
    // Under both thresholds a swipe is no longer a swipe, but a drag is still reported.
    expect(recognize(events, { swipeDistance: 100, swipeVelocity: 10 }).map((result) => result.kind)).toEqual(["drag"]);
    expect(recognize(events, { longPressMs: 100 })[0]?.kind).toBe("swipe");
  });
});
