import { describe, expect, it } from "vite-plus/test";
import {
  IDLE_AFTER,
  idleThreshold,
  pointerActivity,
  pointerIdle,
  pointerState,
} from "../../../dom/src/foundation/platform/pointer";

const move = { type: "pointermove", pointerType: "mouse" };

describe("pointerState", () => {
  it("starts still, with no device known", () => {
    expect(pointerState(1_000)).toEqual({ activity: 1_000, kind: "unknown", pressing: false });
  });

  it("starts at zero for a clock it cannot read", () => {
    expect(pointerState(Number.NaN).activity).toBe(0);
    expect(pointerState().activity).toBe(0);
  });
});

describe("pointerActivity", () => {
  const idle = pointerState(0);

  it("counts a move, a press and a release as activity", () => {
    expect(pointerActivity(idle, move, 100).activity).toBe(100);
    expect(pointerActivity(idle, { type: "pointerdown" }, 100)).toEqual({
      activity: 100,
      kind: "unknown",
      pressing: true,
    });
    const pressed = pointerActivity(idle, { type: "pointerdown" }, 100);
    expect(pointerActivity(pressed, { type: "pointerup" }, 250)).toEqual({
      activity: 250,
      kind: "unknown",
      pressing: false,
    });
    expect(pointerActivity(pressed, { type: "pointercancel" }, 250).pressing).toBe(false);
    expect(pointerActivity(idle, { type: "wheel" }, 300).activity).toBe(300);
  });

  it("ignores the event that means the pointer has gone", () => {
    expect(pointerActivity(idle, { type: "pointerleave" }, 500)).toBe(idle);
    expect(pointerActivity(idle, { type: "pointerenter" }, 500)).toBe(idle);
    expect(pointerActivity(idle, { type: "keydown" }, 500)).toBe(idle);
  });

  it("remembers the device a signal names, and keeps the known one otherwise", () => {
    expect(pointerActivity(idle, { type: "pointerdown", pointerType: "touch" }, 10).kind).toBe("touch");
    expect(pointerActivity(idle, { type: "pointerdown", pointerType: "pen" }, 10).kind).toBe("pen");
    const touch = pointerActivity(idle, { type: "pointerdown", pointerType: "touch" }, 10);
    // Safari before 13 sends an empty pointerType for a mouse.
    expect(pointerActivity(touch, { type: "pointermove", pointerType: "" }, 20).kind).toBe("touch");
    expect(pointerActivity(touch, { type: "pointermove" }, 20).kind).toBe("touch");
  });

  it("still tracks a press when the clock cannot be read", () => {
    const broken = pointerActivity(pointerActivity(idle, { type: "pointerdown" }, 100), { type: "pointerup" }, Number.NaN);
    expect(broken).toEqual({ activity: 100, kind: "unknown", pressing: false });
  });

  it("is idempotent for the same event", () => {
    const once = pointerActivity(idle, move, 100);
    expect(pointerActivity(idle, move, 100)).toEqual(once);
  });
});

describe("pointerIdle", () => {
  const active = pointerState(1_000);

  it("is not idle before the threshold", () => {
    expect(pointerIdle(active, 1_999)).toEqual({ idle: false, waited: 999 });
  });

  it("is idle at the threshold, because 'after N ms' includes N", () => {
    expect(pointerIdle(active, 1_000 + IDLE_AFTER)).toEqual({ idle: true, waited: IDLE_AFTER });
    expect(pointerIdle(active, 10_000)).toEqual({ idle: true, waited: 9_000 });
  });

  it("keeps a press awake however long it lasts", () => {
    const pressed = pointerActivity(active, { type: "pointerdown" }, 1_200);
    expect(pointerIdle(pressed, 60_000)).toEqual({ idle: false, waited: 58_800 });
  });

  it("clamps a clock that went backwards instead of reading a negative wait", () => {
    expect(pointerIdle(active, 500)).toEqual({ idle: false, waited: 0 });
  });

  it("answers not idle when the clock cannot be read", () => {
    expect(pointerIdle(active, Number.NaN)).toEqual({ idle: false, waited: 0 });
  });

  it("takes its own threshold, and refuses one it cannot use", () => {
    expect(pointerIdle(active, 1_500, { idleAfter: 500 }).idle).toBe(true);
    expect(pointerIdle(active, 1_500, { idleAfter: 0 }).idle).toBe(false);
    expect(pointerIdle(active, 1_500, { idleAfter: Number.NaN }).idle).toBe(false);
    expect(pointerIdle(active, 1_500, { idleAfter: -1 }).idle).toBe(false);
  });

  it("answers the same question the same way twice", () => {
    expect(pointerIdle(active, 5_000)).toEqual(pointerIdle(active, 5_000));
  });
});

describe("idleThreshold", () => {
  it("is the default unless a usable one was asked for", () => {
    expect(idleThreshold()).toBe(IDLE_AFTER);
    expect(idleThreshold({ idleAfter: 750 })).toBe(750);
    expect(idleThreshold({ idleAfter: 0 })).toBe(IDLE_AFTER);
    expect(idleThreshold({ idleAfter: Number.POSITIVE_INFINITY })).toBe(IDLE_AFTER);
  });
});
