import { describe, expect, it } from "vite-plus/test";
import { createManualScheduler, type Scheduler } from "../src/clock";
import { easeOut, linear } from "../src/easing";
import {
  parallel,
  sequence,
  stagger,
  tween,
  type Step,
  type StaggerFrom,
} from "../src/orchestration";
import { createTestDriver } from "./driver";

// These tests never rely on wall time: every assertion about "when" is a
// timestamp from a scheduler the test advances by hand. A stagger that quietly
// used setTimeout would fail here rather than pass slowly.

/** Lets two microtask turns pass, enough for a chain of .then continuations. */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/**
 * A scheduler that counts what the orchestrator asks of it. It wraps a manual
 * scheduler, so it can be advanced exactly like one.
 */
function countedScheduler(base: Scheduler): {
  scheduler: Scheduler;
  counts: { requests: number; cancels: number };
} {
  const counts = { requests: 0, cancels: 0 };
  return {
    counts,
    scheduler: {
      now: () => base.now(),
      request: (callback) => {
        counts.requests += 1;
        return base.request(callback);
      },
      cancel: (handle) => {
        counts.cancels += 1;
        base.cancel(handle);
      },
    },
  };
}

/** Resolves after `frames` scheduler frames, for a step that genuinely takes time. */
function waitFrames(scheduler: Scheduler, frames: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let remaining = frames;
    const tick = (): void => {
      remaining -= 1;
      if (remaining <= 0) resolve();
      else scheduler.request(tick);
    };
    scheduler.request(tick);
  });
}

describe("stagger", () => {
  it("starts the steps in array order, one delay apart, on scheduler frames", async () => {
    const driver = createTestDriver();
    const started: Array<[number, number]> = [];
    const steps: Step[] = [0, 1, 2].map((index) => () => {
      started.push([index, driver.scheduler.now()]);
    });

    const done = stagger(steps, { scheduler: driver.scheduler, delayMs: 32 });
    expect(started).toEqual([[0, 0]]);

    // Nothing happens without a frame, even though only 16ms of the 32 have to
    // pass: the scheduler is the only thing allowed to move time.
    driver.scheduler.advance(16);
    expect(started).toEqual([[0, 0]]);

    driver.scheduler.advance(16);
    expect(started).toEqual([
      [0, 0],
      [1, 32],
    ]);

    driver.scheduler.advance(200);
    expect(started).toEqual([
      [0, 0],
      [1, 32],
      [2, 64],
    ]);
    await expect(done).resolves.toBeUndefined();
  });

  it("counts the delay from the last step when from is end", async () => {
    const driver = createTestDriver();
    const started: Array<[number, number]> = [];
    const steps: Step[] = [0, 1, 2, 3].map((index) => () => {
      started.push([index, driver.scheduler.now()]);
    });

    const done = stagger(steps, { scheduler: driver.scheduler, delayMs: 32, from: "end" });
    expect(started).toEqual([[3, 0]]);

    driver.scheduler.advance(200);
    expect(started).toEqual([
      [3, 0],
      [2, 32],
      [1, 64],
      [0, 96],
    ]);
    await expect(done).resolves.toBeUndefined();
  });

  it("starts in the middle and moves outwards when from is center", async () => {
    const driver = createTestDriver();
    const started: Array<[number, number]> = [];
    const steps: Step[] = [0, 1, 2, 3, 4].map((index) => () => {
      started.push([index, driver.scheduler.now()]);
    });

    const done = stagger(steps, { scheduler: driver.scheduler, delayMs: 32, from: "center" });
    // The middle step has no delay; equal delays start in array order.
    expect(started).toEqual([[2, 0]]);

    driver.scheduler.advance(200);
    expect(started).toEqual([
      [2, 0],
      [1, 32],
      [3, 32],
      [0, 64],
      [4, 64],
    ]);
    await expect(done).resolves.toBeUndefined();
  });

  it("resolves only after the last step has settled", async () => {
    const driver = createTestDriver();
    let settled = false;
    const done = stagger([() => {}, () => waitFrames(driver.scheduler, 3)], {
      scheduler: driver.scheduler,
      delayMs: 0,
    });
    void done.then(() => {
      settled = true;
    });

    await flush();
    expect(settled).toBe(false);

    driver.scheduler.advance(16 * 3);
    await expect(done).resolves.toBeUndefined();
    expect(settled).toBe(true);
  });

  it("rejects with the first error after the other steps settle", async () => {
    const driver = createTestDriver();
    const events: string[] = [];
    const failure = new Error("first failure");
    const done = stagger(
      [
        () => {
          events.push("a");
          throw failure;
        },
        () => {
          events.push("b");
          return waitFrames(driver.scheduler, 3).then(() => {
            events.push("b settled");
          });
        },
        () => {
          events.push("c");
          throw new Error("later failure");
        },
      ],
      { scheduler: driver.scheduler, delayMs: 32 },
    );

    driver.scheduler.advance(200);
    await expect(done).rejects.toBe(failure);
    // c started and b was allowed to settle even though a had already failed.
    expect(events).toEqual(["a", "b", "c", "b settled"]);
  });

  it("rejects with the first error in time, not the first in the list", async () => {
    const driver = createTestDriver();
    const failure = new Error("first to fail");
    const done = stagger(
      [
        () => waitFrames(driver.scheduler, 2),
        () => waitFrames(driver.scheduler, 1).then(() => Promise.reject(failure)),
      ],
      { scheduler: driver.scheduler, delayMs: 0 },
    );

    driver.scheduler.advance(16 * 3);
    await expect(done).rejects.toBe(failure);
  });

  it("resolves an empty run without asking the scheduler for a frame", async () => {
    const { scheduler, counts } = countedScheduler(createManualScheduler());
    await expect(stagger([], { scheduler, delayMs: 32 })).resolves.toBeUndefined();
    expect(counts.requests).toBe(0);
  });

  it("starts every step at once and schedules no delay under reduced motion", async () => {
    const { scheduler, counts } = countedScheduler(createManualScheduler());
    const order: number[] = [];
    const steps: Step[] = [0, 1, 2].map((index) => () => {
      order.push(index);
    });

    const done = stagger(steps, { scheduler, delayMs: 1000, reducedMotion: true });
    expect(order).toEqual([0, 1, 2]);
    await expect(done).resolves.toBeUndefined();
    expect(counts.requests).toBe(0);
  });

  it("rejects an invalid delay or origin", () => {
    const scheduler = createManualScheduler();
    const step: Step = () => {};
    expect(() => stagger([step], { scheduler, delayMs: -1 })).toThrow(RangeError);
    expect(() => stagger([step], { scheduler, delayMs: Number.NaN })).toThrow(RangeError);
    expect(() =>
      stagger([step], { scheduler, delayMs: 10, from: "middle" as unknown as StaggerFrom }),
    ).toThrow(RangeError);
  });
});

describe("sequence", () => {
  it("starts each step only after the previous one resolved", async () => {
    const scheduler = createManualScheduler();
    const started: number[] = [];
    const releases: Array<() => void> = [];
    const steps: Step[] = [0, 1, 2].map((index) => () => {
      started.push(index);
      return new Promise<void>((resolve) => {
        releases.push(resolve);
      });
    });

    const done = sequence(steps, { scheduler });
    await flush();
    expect(started).toEqual([0]);

    releases[0]?.();
    await flush();
    expect(started).toEqual([0, 1]);

    releases[1]?.();
    await flush();
    expect(started).toEqual([0, 1, 2]);

    releases[2]?.();
    await expect(done).resolves.toBeUndefined();
  });

  it("runs synchronous steps to the end without waiting for a frame", async () => {
    const { scheduler, counts } = countedScheduler(createManualScheduler());
    const order: string[] = [];
    const done = sequence(
      [
        () => {
          order.push("first");
        },
        () => {
          order.push("second");
        },
      ],
      { scheduler },
    );
    await expect(done).resolves.toBeUndefined();
    expect(order).toEqual(["first", "second"]);
    expect(counts.requests).toBe(0);
  });

  it("rejects on the first failure and starts nothing after it", async () => {
    const order: number[] = [];
    const failure = new Error("stop here");
    const done = sequence(
      [
        () => {
          order.push(0);
        },
        () => {
          order.push(1);
          throw failure;
        },
        () => {
          order.push(2);
        },
      ],
      { scheduler: createManualScheduler() },
    );

    await expect(done).rejects.toBe(failure);
    expect(order).toEqual([0, 1]);
  });

  it("accepts reduced motion without changing the order", async () => {
    const order: number[] = [];
    const steps: Step[] = [0, 1, 2].map((index) => () => {
      order.push(index);
    });
    await expect(
      sequence(steps, { scheduler: createManualScheduler(), reducedMotion: true }),
    ).resolves.toBeUndefined();
    expect(order).toEqual([0, 1, 2]);
  });

  it("resolves an empty sequence", async () => {
    await expect(sequence([], { scheduler: createManualScheduler() })).resolves.toBeUndefined();
  });
});

describe("parallel", () => {
  it("starts every step before any of them resolves", async () => {
    const starts: number[] = [];
    const releases: Array<() => void> = [];
    const steps: Step[] = [0, 1, 2].map((index) => () => {
      starts.push(index);
      return new Promise<void>((resolve) => {
        releases.push(resolve);
      });
    });

    const done = parallel(steps, { scheduler: createManualScheduler() });
    expect(starts).toEqual([0, 1, 2]);

    let resolved = false;
    void done.then(() => {
      resolved = true;
    });
    await flush();
    expect(resolved).toBe(false);

    for (const release of releases) release();
    await expect(done).resolves.toBeUndefined();
    expect(resolved).toBe(true);
  });

  it("waits for every step to settle before rejecting with the first error", async () => {
    const driver = createTestDriver();
    const events: string[] = [];
    const failure = new Error("early failure");
    const done = parallel(
      [
        () => {
          events.push("fails");
          throw failure;
        },
        () => {
          events.push("slow");
          return waitFrames(driver.scheduler, 4).then(() => {
            events.push("slow settled");
          });
        },
      ],
      { scheduler: driver.scheduler },
    );

    expect(events).toEqual(["fails", "slow"]);
    driver.scheduler.advance(16 * 4);
    await expect(done).rejects.toBe(failure);
    expect(events).toEqual(["fails", "slow", "slow settled"]);
  });

  it("resolves an empty run without scheduling anything", async () => {
    const { scheduler, counts } = countedScheduler(createManualScheduler());
    await expect(parallel([], { scheduler })).resolves.toBeUndefined();
    expect(counts.requests).toBe(0);
  });
});

describe("tween", () => {
  it("samples once per frame and lands exactly on the target", async () => {
    const driver = createTestDriver();
    const updates: Array<[number, number]> = [];
    const done = tween(driver, 0, 100, {
      durationMs: 100,
      easing: linear,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    driver.scheduler.advance(48);
    expect(updates).toHaveLength(3);
    expect(updates[0]?.[0]).toBeCloseTo(16, 9);
    expect(updates[1]?.[0]).toBeCloseTo(32, 9);
    expect(updates[2]?.[0]).toBeCloseTo(48, 9);
    expect(updates[2]?.[1]).toBeCloseTo(0.48, 12);

    driver.scheduler.advance(52);
    expect(updates).toHaveLength(7);
    expect(updates[6]).toEqual([100, 1]);
    await expect(done).resolves.toBe(100);
  });

  it("honours the easing it is given", async () => {
    const driver = createTestDriver();
    const updates: number[] = [];
    const done = tween(driver, 0, 100, {
      durationMs: 100,
      easing: easeOut,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(32);
    expect(updates).toHaveLength(2);
    expect(updates[1]).toBeCloseTo(100 * easeOut(0.32), 9);

    driver.scheduler.advance(68);
    await expect(done).resolves.toBe(100);
    expect(updates[updates.length - 1]).toBe(100);
  });

  it("keeps the last value when the signal cancels it", async () => {
    const driver = createTestDriver();
    const controller = new AbortController();
    const updates: number[] = [];
    const done = tween(driver, 0, 100, {
      durationMs: 100,
      signal: controller.signal,
      onUpdate: (value) => updates.push(value),
    });

    driver.scheduler.advance(48);
    expect(updates).toEqual([16, 32, 48]);

    controller.abort();
    await expect(done).resolves.toBe(48);

    // The frame that was already requested is cancelled, not just ignored.
    driver.scheduler.advance(1000);
    expect(updates).toHaveLength(3);
  });

  it("stops when the signal is aborted from inside onUpdate", async () => {
    const driver = createTestDriver();
    const controller = new AbortController();
    const updates: number[] = [];
    const done = tween(driver, 0, 100, {
      durationMs: 100,
      signal: controller.signal,
      onUpdate: (value) => {
        updates.push(value);
        if (updates.length === 2) controller.abort();
      },
    });

    // Frame 32 aborts while it is still running; the next frame is never sent.
    driver.scheduler.advance(32);
    await expect(done).resolves.toBe(32);
    driver.scheduler.advance(500);
    expect(updates).toEqual([16, 32]);
  });

  it("never starts a frame when the signal is already aborted", async () => {
    const driver = createTestDriver();
    const controller = new AbortController();
    controller.abort();
    await expect(
      tween(driver, 7, 100, { durationMs: 100, signal: controller.signal }),
    ).resolves.toBe(7);
    expect(driver.scheduler.now()).toBe(0);
  });

  it("jumps to the target without a frame under reduced motion", async () => {
    const driver = createTestDriver(true);
    const updates: Array<[number, number]> = [];
    const done = tween(driver, 0, 100, {
      durationMs: 100,
      onUpdate: (value, progress) => updates.push([value, progress]),
    });

    expect(updates).toEqual([[100, 1]]);
    await expect(done).resolves.toBe(100);
    driver.scheduler.advance(500);
    expect(updates).toHaveLength(1);
  });

  it("defaults to 300ms and linear", async () => {
    const driver = createTestDriver();
    const updates: number[] = [];
    const done = tween(driver, 0, 100, { onUpdate: (value) => updates.push(value) });

    driver.scheduler.advance(144);
    expect(updates[updates.length - 1]).toBeCloseTo(48, 9);

    driver.scheduler.advance(156);
    await expect(done).resolves.toBe(100);
    expect(updates[updates.length - 1]).toBe(100);
  });

  it("resolves a zero-length tween synchronously", async () => {
    const driver = createTestDriver();
    await expect(tween(driver, 5, 10, { durationMs: 0 })).resolves.toBe(10);
  });

  it("rejects non-finite endpoints and durations", () => {
    const driver = createTestDriver();
    expect(() => tween(driver, Number.NaN, 1)).toThrow(RangeError);
    expect(() => tween(driver, 0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => tween(driver, 0, 1, { durationMs: -1 })).toThrow(RangeError);
    expect(() => tween(driver, 0, 1, { durationMs: Number.NaN })).toThrow(RangeError);
  });
});
