import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_SLOP,
  idleSession,
  isManipulating,
  reduceSession,
  sessionValue,
} from "../../src/foundation/direct-manipulation/session";
import type { ManipulationSession } from "../../src/foundation/direct-manipulation/session";

const origin = { x: 0, y: 0 };

/** A session with a press in progress, ready for a move. */
function pressed(value = "start"): ManipulationSession<string> {
  return reduceSession(idleSession("before"), {
    type: "press",
    pointerId: 1,
    at: origin,
    value,
  });
}

/** A session that has travelled past the slop and is live. */
function active(value = "live"): ManipulationSession<string> {
  return reduceSession(pressed(), {
    type: "move",
    pointerId: 1,
    at: { x: DEFAULT_SLOP, y: 0 },
    value,
  });
}

describe("idleSession", () => {
  it("holds a value with nothing in progress", () => {
    expect(idleSession(7)).toEqual({ phase: "idle", value: 7 });
    expect(sessionValue(idleSession(7))).toBe(7);
    expect(isManipulating(idleSession(7))).toBe(false);
  });
});

describe("reduceSession: press", () => {
  it("starts pending, keeping the value as the one a cancel restores", () => {
    const session = pressed("start");
    expect(session).toEqual({
      phase: "pending",
      start: "start",
      value: "start",
      origin,
      pointerId: 1,
    });
    expect(isManipulating(session)).toBe(true);
  });

  it("keeps the caller's object by reference, not a copy", () => {
    const value = { x: 1 };
    const session = reduceSession(idleSession({ x: 0 }), {
      type: "press",
      pointerId: 1,
      at: origin,
      value,
    });
    expect(sessionValue(session)).toBe(value);
  });

  it("ignores a second pointer while a gesture owns the session", () => {
    const pending = pressed();
    const second = reduceSession(pending, {
      type: "press",
      pointerId: 2,
      at: { x: 50, y: 50 },
      value: "other",
    });
    expect(second).toBe(pending);
    const live = active();
    expect(
      reduceSession(live, { type: "press", pointerId: 2, at: { x: 0, y: 0 }, value: "other" }),
    ).toBe(live);
  });

  it("ignores a press with no usable position", () => {
    const idle = idleSession("before");
    expect(
      reduceSession(idle, {
        type: "press",
        pointerId: 1,
        at: { x: Number.NaN, y: 0 },
        value: "start",
      }),
    ).toBe(idle);
  });
});

describe("reduceSession: move", () => {
  it("holds the value while the pointer is inside the slop", () => {
    const pending = pressed();
    const jitter = reduceSession(pending, {
      type: "move",
      pointerId: 1,
      at: { x: 2, y: 2 },
      value: "jitter",
    });
    expect(jitter).toEqual(pending);
    // A press that never travels must not nudge the element.
    expect(sessionValue(jitter)).toBe("start");
  });

  it("becomes active when the pointer reaches the slop, and only then", () => {
    const pending = pressed();
    const almost = reduceSession(pending, {
      type: "move",
      pointerId: 1,
      at: { x: DEFAULT_SLOP - 0.001, y: 0 },
      value: "moved",
    });
    expect(almost.phase).toBe("pending");
    const reached = reduceSession(pending, {
      type: "move",
      pointerId: 1,
      at: { x: DEFAULT_SLOP, y: 0 },
      value: "moved",
    });
    expect(reached.phase).toBe("active");
    expect(sessionValue(reached)).toBe("moved");
  });

  it("carries the start value through the activation", () => {
    const session = active();
    expect(session.phase).toBe("active");
    if (session.phase !== "active") {
      return;
    }
    expect(session.start).toBe("start");
    expect(session.value).toBe("live");
    expect(session.origin).toEqual(origin);
    expect(session.pointerId).toBe(1);
  });

  it("replaces the value on every move once active", () => {
    const first = active("one");
    const second = reduceSession(first, {
      type: "move",
      pointerId: 1,
      at: { x: 20, y: 0 },
      value: "two",
    });
    expect(sessionValue(second)).toBe("two");
    if (second.phase !== "active") {
      return;
    }
    expect(second.start).toBe("start");
  });

  it("ignores a move from another pointer", () => {
    const pending = pressed();
    expect(
      reduceSession(pending, { type: "move", pointerId: 2, at: { x: 50, y: 0 }, value: "x" }),
    ).toBe(pending);
  });

  it("ignores a move with no usable position", () => {
    const pending = pressed();
    expect(
      reduceSession(pending, {
        type: "move",
        pointerId: 1,
        at: { x: Number.NaN, y: 0 },
        value: "x",
      }),
    ).toBe(pending);
  });

  it("ignores a move when nothing is pressed", () => {
    const idle = idleSession("before");
    expect(
      reduceSession(idle, { type: "move", pointerId: 1, at: { x: 100, y: 0 }, value: "x" }),
    ).toBe(idle);
  });

  it("activates on a huge jump without arithmetic trouble", () => {
    const session = reduceSession(pressed(), {
      type: "move",
      pointerId: 1,
      at: { x: 1e12, y: -1e12 },
      value: "far",
    });
    expect(session.phase).toBe("active");
  });
});

describe("reduceSession: release", () => {
  it("finishes with the last live value", () => {
    const session = reduceSession(active("live"), { type: "release", pointerId: 1 });
    expect(session).toEqual({
      phase: "ended",
      start: "start",
      value: "live",
      activated: true,
      cancelled: false,
    });
    expect(isManipulating(session)).toBe(false);
  });

  it("finishes a click that never travelled with the start value", () => {
    const session = reduceSession(pressed("start"), { type: "release", pointerId: 1 });
    expect(session).toEqual({
      phase: "ended",
      start: "start",
      value: "start",
      activated: false,
      cancelled: false,
    });
  });

  it("ignores a release from another pointer", () => {
    const pending = pressed();
    expect(reduceSession(pending, { type: "release", pointerId: 2 })).toBe(pending);
  });

  it("does not undo the outcome when a release arrives twice", () => {
    const ended = reduceSession(active("live"), { type: "release", pointerId: 1 });
    expect(reduceSession(ended, { type: "release", pointerId: 1 })).toBe(ended);
  });
});

describe("reduceSession: cancel", () => {
  it("restores the start value", () => {
    const session = reduceSession(active("live"), { type: "cancel" });
    expect(session).toEqual({
      phase: "ended",
      start: "start",
      value: "start",
      activated: true,
      cancelled: true,
    });
  });

  it("restores the start value from pending too", () => {
    const session = reduceSession(pressed("start"), { type: "cancel", pointerId: 1 });
    expect(session).toEqual({
      phase: "ended",
      start: "start",
      value: "start",
      activated: false,
      cancelled: true,
    });
  });

  it("ignores a cancel from another pointer", () => {
    const pending = pressed();
    expect(reduceSession(pending, { type: "cancel", pointerId: 2 })).toBe(pending);
  });

  it("does nothing when there is nothing to cancel", () => {
    const idle = idleSession("before");
    expect(reduceSession(idle, { type: "cancel" })).toBe(idle);
    const ended = reduceSession(active(), { type: "release", pointerId: 1 });
    expect(reduceSession(ended, { type: "cancel" })).toBe(ended);
  });
});

describe("reduceSession: options", () => {
  it("honours a slop the host asked for", () => {
    const pending = pressed();
    const at = (distance: number): { x: number; y: number } => ({ x: distance, y: 0 });
    expect(
      reduceSession(pending, { type: "move", pointerId: 1, at: at(9), value: "x" }, { slop: 10 })
        .phase,
    ).toBe("pending");
    expect(
      reduceSession(pending, { type: "move", pointerId: 1, at: at(10), value: "x" }, { slop: 10 })
        .phase,
    ).toBe("active");
  });

  it("activates on any move with no slop, including a move of nothing", () => {
    expect(
      reduceSession(
        pressed(),
        { type: "move", pointerId: 1, at: { x: 0, y: 0 }, value: "x" },
        { slop: 0 },
      ).phase,
    ).toBe("active");
  });

  it("reads a broken slop as the default rather than as no threshold", () => {
    const pending = pressed();
    expect(
      reduceSession(pending, { type: "move", pointerId: 1, at: { x: 3.9, y: 0 }, value: "x" }, {
        slop: Number.NaN,
      }).phase,
    ).toBe("pending");
    expect(
      reduceSession(pending, { type: "move", pointerId: 1, at: { x: 4, y: 0 }, value: "x" }, {
        slop: -1,
      }).phase,
    ).toBe("active");
  });
});

describe("reduceSession: a new gesture after an end", () => {
  it("starts pending again with the new value", () => {
    const ended = reduceSession(active("live"), { type: "release", pointerId: 1 });
    const again = reduceSession(ended, {
      type: "press",
      pointerId: 7,
      at: { x: 5, y: 5 },
      value: "next",
    });
    expect(again).toEqual({
      phase: "pending",
      start: "next",
      value: "next",
      origin: { x: 5, y: 5 },
      pointerId: 7,
    });
  });

  it("is stable when the same move is applied twice", () => {
    const once = reduceSession(active(), {
      type: "move",
      pointerId: 1,
      at: { x: 30, y: 40 },
      value: "next",
    });
    const twice = reduceSession(once, {
      type: "move",
      pointerId: 1,
      at: { x: 30, y: 40 },
      value: "next",
    });
    expect(twice).toEqual(once);
  });
});

describe("isManipulating and sessionValue", () => {
  it("tells a gesture that owns the value from one that does not", () => {
    expect(isManipulating(idleSession("a"))).toBe(false);
    expect(isManipulating(pressed())).toBe(true);
    expect(isManipulating(active())).toBe(true);
    expect(isManipulating(reduceSession(active(), { type: "release", pointerId: 1 }))).toBe(false);
    expect(isManipulating(reduceSession(active(), { type: "cancel" }))).toBe(false);
  });

  it("reads the value in every phase", () => {
    expect(sessionValue(idleSession("idle"))).toBe("idle");
    expect(sessionValue(pressed("pending"))).toBe("pending");
    expect(sessionValue(active("live"))).toBe("live");
    expect(sessionValue(reduceSession(active("live"), { type: "release", pointerId: 1 }))).toBe("live");
    expect(sessionValue(reduceSession(active("live"), { type: "cancel" }))).toBe("start");
  });
});
