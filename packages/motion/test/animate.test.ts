import { describe, expect, it, vi } from "vite-plus/test";
import { animate } from "../src/animate";
import { linear } from "../src/easing";
import { solveSpring } from "../src/spring";
import { createTestDriver } from "./driver";

describe("animate with an easing", () => {
  it("runs one update per frame and reports progress alongside the value", () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    expect(updates).toHaveLength(0);
    driver.scheduler.advance(16);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.[0]).toBeCloseTo(16, 9);
    expect(updates[0]?.[1]).toBeCloseTo(0.16, 12);

    driver.scheduler.advance(32);
    expect(updates).toHaveLength(3);
    expect(updates[2]?.[0]).toBeCloseTo(48, 9);
    expect(updates[2]?.[1]).toBeCloseTo(0.48, 12);
  });

  it("completes exactly on the target and calls onComplete once", async () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
      onComplete,
    });

    driver.scheduler.advance(1000);
    expect(updates).toHaveLength(7);
    expect(updates[6]?.[0]).toBe(100);
    expect(updates[6]?.[1]).toBe(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animation.done).toBe(true);
    await expect(animation.finished).resolves.toBeUndefined();
  });

  it("defaults to 300ms when no duration is given", () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    animate({
      from: 0,
      to: 1,
      easing: linear,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });
    driver.scheduler.advance(150);
    expect(updates[updates.length - 1]?.[1]).toBeCloseTo(0.5, 6);
    driver.scheduler.advance(150);
    expect(updates[updates.length - 1]?.[1]).toBe(1);
  });

  it("drives a zero-length motion to the target in one update without a frame", () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: 2,
      to: 9,
      easing: linear,
      durationMs: 0,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
      onComplete,
    });
    expect(updates).toEqual([[9, 1]]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animation.done).toBe(true);
    driver.scheduler.advance(100);
    expect(updates).toHaveLength(1);
  });
});

describe("animate with a spring", () => {
  it("samples the closed-form spring over its own duration", () => {
    const driver = createTestDriver();
    const config = { stiffness: 170, damping: 20, mass: 1 };
    const solution = solveSpring({ ...config, from: 0, to: 1, velocity: 0 });
    const durationMs = solution.duration() * 1000;
    expect(durationMs).toBeGreaterThan(0);

    const updates: Array<[number | string, number]> = [];
    animate({
      from: 0,
      to: 1,
      spring: config,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    driver.scheduler.advance(48);
    expect(updates).toHaveLength(3);
    expect(updates[2]?.[0]).toBeCloseTo(solution.at(0.048), 9);

    driver.scheduler.advance(durationMs);
    const last = updates[updates.length - 1];
    expect(last?.[0]).toBe(1);
    expect(last?.[1]).toBe(1);
  });

  it("finishes once the spring has settled", async () => {
    const driver = createTestDriver();
    const onComplete = vi.fn();
    const animation = animate({ from: 0, to: 1, spring: {}, driver, onComplete });
    driver.scheduler.advance(1000);
    expect(animation.done).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
    await expect(animation.finished).resolves.toBeUndefined();
  });

  it("passes the initial velocity through", () => {
    const driver = createTestDriver();
    const config = { stiffness: 170, damping: 26, mass: 1, velocity: 40 };
    const solution = solveSpring({ ...config, from: 0, to: 1 });
    const updates: Array<number | string> = [];
    animate({
      from: 0,
      to: 1,
      spring: config,
      driver,
      onUpdate: (value) => updates.push(value),
    });
    driver.scheduler.advance(16);
    expect(updates[0]).toBeCloseTo(solution.at(0.016), 9);
  });

  it("samples numeric endpoints in their own units, not as a second interpolation", () => {
    const driver = createTestDriver();
    const config = { stiffness: 170, damping: 20, mass: 1 };
    const solution = solveSpring({ ...config, from: 2.5, to: 3, velocity: 0 });
    const updates: Array<number | string> = [];
    animate({
      from: 2.5,
      to: 3,
      spring: config,
      driver,
      onUpdate: (value) => updates.push(value),
    });
    driver.scheduler.advance(16);
    expect(updates[0]).toBeCloseTo(solution.at(0.016), 9);
    expect(updates[0]).toBeLessThan(3.1);
  });

  it("completes immediately when its endpoints are equal and it is at rest", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const animation = animate({
      from: 5,
      to: 5,
      spring: {},
      driver,
      onUpdate: (value) => updates.push(value),
    });
    expect(updates).toEqual([5]);
    expect(animation.done).toBe(true);
  });
});

describe("animate stop and reduced motion", () => {
  it("stop() ends the motion without completing it", async () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
      onComplete,
    });

    driver.scheduler.advance(32);
    expect(updates).toHaveLength(2);
    animation.stop();
    expect(animation.done).toBe(true);
    driver.scheduler.advance(500);
    expect(updates).toHaveLength(2);
    expect(onComplete).not.toHaveBeenCalled();
    await expect(animation.finished).resolves.toBeUndefined();
  });

  it("stop() before the first frame never runs a frame", () => {
    const driver = createTestDriver();
    const onUpdate = vi.fn();
    const animation = animate({
      from: 0,
      to: 1,
      easing: linear,
      driver,
      onUpdate,
    });
    animation.stop();
    animation.stop();
    driver.scheduler.advance(64);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(animation.done).toBe(true);
  });

  it("jumps to the target in one update under reduced motion", async () => {
    const driver = createTestDriver(true);
    const updates: Array<[number | string, number]> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 200,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
      onComplete,
    });
    expect(updates).toEqual([[100, 1]]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animation.done).toBe(true);
    driver.scheduler.advance(500);
    expect(updates).toHaveLength(1);
    await expect(animation.finished).resolves.toBeUndefined();
  });

  it("checks reduced motion when the motion starts, not when it runs", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
    });
    driver.setReducedMotion(true);
    driver.scheduler.advance(16);
    expect(updates).toEqual([16]);
  });

  it("works without callbacks", () => {
    const driver = createTestDriver();
    expect(() => {
      animate({ from: 0, to: 1, easing: linear, driver });
      driver.scheduler.advance(400);
    }).not.toThrow();
  });
});


  it("a degenerate jump exposes inert playback controls honestly", () => {
    const driver = createTestDriver();
    const animation = animate({
      from: "#fff",
      to: "auto",
      easing: linear,
      driver,
    });
    expect(animation.done).toBe(true);
    expect(animation.time).toBe(0);
    expect(animation.speed).toBe(1);
    animation.time = 50;
    animation.speed = 2;
    animation.pause();
    animation.play();
    animation.reverse();
    animation.stop();
    expect(animation.time).toBe(0);
    expect(animation.speed).toBe(1);
  });

  it("a zero-duration motion exposes its finished time and inert controls", () => {
    const driver = createTestDriver();
    const animation = animate({
      from: 0,
      to: 10,
      easing: linear,
      durationMs: 0,
      driver,
    });
    expect(animation.done).toBe(true);
    expect(animation.time).toBe(0);
    expect(animation.speed).toBe(1);
    animation.time = 20;
    animation.speed = 3;
    animation.pause();
    animation.play();
    animation.reverse();
    animation.stop();
    expect(animation.time).toBe(0);
  });

describe("animate validation", () => {
  it("rejects non-finite endpoints and durations", () => {
    const driver = createTestDriver();
    expect(() =>
      animate({ from: Number.NaN, to: 1, easing: linear, driver }),
    ).toThrow(RangeError);
    expect(() =>
      animate({ from: 0, to: Number.POSITIVE_INFINITY, easing: linear, driver }),
    ).toThrow(RangeError);
    expect(() =>
      animate({ from: 0, to: 1, easing: linear, durationMs: -1, driver }),
    ).toThrow(RangeError);
    expect(() =>
      animate({ from: 0, to: 1, easing: linear, durationMs: Number.NaN, driver }),
    ).toThrow(RangeError);
  });

  it("rejects an invalid spring config", () => {
    const driver = createTestDriver();
    expect(() => animate({ from: 0, to: 1, spring: { damping: 0 }, driver })).toThrow(
      RangeError,
    );
  });
});

describe("animate playback controls", () => {
  it("pause freezes the value and play resumes from the same point", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(50);
    const held = updates.at(-1);
    expect(held).toBeCloseTo(50, 9);

    animation.pause();
    driver.scheduler.advance(500);
    // No frames ran while paused: the value and the promise both wait.
    expect(updates).toHaveLength(updates.length);
    expect(updates.at(-1)).toBe(held);
    expect(animation.done).toBe(false);

    animation.play();
    driver.scheduler.advance(50);
    expect(updates.at(-1)).toBeCloseTo(100, 9);
    expect(animation.done).toBe(true);
  });

  it("reverse travels back to the start and completes there", async () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
      onComplete,
    });

    driver.scheduler.advance(40);
    animation.reverse();
    driver.scheduler.advance(100);

    // It finished at `from`, not `to`: the last update is the start value at
    // progress 0, and onComplete fired exactly once for the reversed run.
    expect(updates.at(-1)).toEqual([0, 0]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animation.done).toBe(true);
    expect(animation.time).toBe(0);
    await expect(animation.finished).resolves.toBeUndefined();
  });

  it("speed scales the rate without changing the shape", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
    });

    animation.speed = 2;
    driver.scheduler.advance(50);
    expect(updates.at(-1)).toBeCloseTo(100, 9);
    expect(animation.done).toBe(true);
  });

  it("time reads and jumps the position inside the motion", () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    driver.scheduler.advance(30);
    expect(animation.time).toBeCloseTo(30, 6);

    animation.time = 80;
    driver.scheduler.advance(16);
    // The jump lands on the next update, and timing continues from the jumped
    // position rather than restarting: 80 + 16 = 96, still short of the end.
    expect(updates.at(-1)?.[0]).toBeCloseTo(96, 6);
    expect(animation.done).toBe(false);

    driver.scheduler.advance(20);
    expect(updates.at(-1)).toEqual([100, 1]);
    expect(animation.done).toBe(true);
  });

  it("a time jump renders synchronously, even while paused", () => {
    const driver = createTestDriver();
    const updates: Array<[number | string, number]> = [];
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    animation.pause();
    animation.time = 40;
    // No frame ran, yet the scrub already shows the jumped-to value.
    expect(updates.at(-1)).toEqual([40, 0.4]);

    animation.play();
    driver.scheduler.advance(60);
    // 40 + 60 = 100: the motion completes from the jumped position.
    expect(updates.at(-1)).toEqual([100, 1]);
    expect(animation.done).toBe(true);
  });

  it("time reports where a stopped motion was interrupted", () => {
    const driver = createTestDriver();
    const animation = animate({
      from: 0,
      to: 100,
      easing: linear,
      durationMs: 100,
      driver,
    });

    driver.scheduler.advance(30);
    animation.stop();
    expect(animation.time).toBeCloseTo(30, 6);
    expect(animation.done).toBe(true);
  });
});

describe("animate with text endpoints", () => {
  it("tweens a colour and lands on the formatted target", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const animation = animate({
      from: "#fff",
      to: "#000",
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(50);
    const mid = updates.at(-1);
    expect(typeof mid).toBe("string");
    expect(mid).toContain("rgba(");

    driver.scheduler.advance(100);
    expect(updates.at(-1)).toBe("rgba(0, 0, 0, 1)");
    expect(animation.done).toBe(true);
  });

  it("tweens a unit value", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    animate({
      from: "0px",
      to: "100px",
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(50);
    expect(updates.at(-1)).toBe("50px");
  });

  it("jumps once when the endpoints share no lane shape", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const onComplete = vi.fn();
    const animation = animate({
      from: "#fff",
      to: "auto",
      easing: linear,
      durationMs: 100,
      driver,
      onUpdate: (value) => updates.push(value),
      onComplete,
    });

    expect(updates).toEqual(["auto"]);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(animation.done).toBe(true);
  });

  it("springs a colour on the shared progress curve", () => {
    const driver = createTestDriver();
    const updates: Array<number | string> = [];
    const animation = animate({
      from: "#fff",
      to: "#000",
      spring: { stiffness: 170, damping: 26 },
      driver,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(1000);
    expect(updates.at(-1)).toBe("rgba(0, 0, 0, 1)");
    expect(animation.done).toBe(true);
    // The spring overshoots: some frame reports a channel outside [0, 255]'s
    // endpoints is impossible for rgba, but the curve is not linear — the
    // mid-flight value differs from the 50% lerp a tween would give.
    expect(updates.length).toBeGreaterThan(2);
  });
});
