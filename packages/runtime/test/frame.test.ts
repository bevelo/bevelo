// The frame's contract, asserted rather than described: every read job before every
// compute job before every write job, beats ordering inside a kind, a demand-driven
// schedule, and a manual clock that lands exactly where the caller asked.
//
// The loop is driven through a fake view, because the seam it exposes is the document
// view's requestAnimationFrame. A test that used a real timer would assert the browser's
// schedule instead of the loop's.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createFrameLoop, createManualFrameLoop } from "../src/frame";
import type { Beat, JobKind } from "../src/types";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

interface TestView {
  requestAnimationFrame(callback: (time: number) => void): number;
  cancelAnimationFrame(handle: number): void;
}

interface TestHarness {
  /** A document whose view has a requestAnimationFrame a test fires by hand. */
  readonly doc: Document;
  /** How many frames are waiting to be delivered. */
  pending(): number;
  /** Delivers the one scheduled frame; throws when the loop scheduled none or two. */
  fire(time?: number): void;
}

function createHarness(): TestHarness {
  let nextHandle = 1;
  const queued = new Map<number, (time: number) => void>();
  const view: TestView = {
    requestAnimationFrame(callback) {
      const handle = nextHandle;
      nextHandle += 1;
      queued.set(handle, callback);
      return handle;
    },
    cancelAnimationFrame(handle) {
      queued.delete(handle);
    },
  };
  return {
    doc: { defaultView: view } as unknown as Document,
    pending: () => queued.size,
    fire(time = 0) {
      // Exactly one: the loop is demand driven, so two queued frames would mean it
      // scheduled a frame nobody asked for, or scheduled the same frame twice.
      if (queued.size !== 1) throw new Error("expected exactly one scheduled frame, found " + queued.size);
      // Snapshot before invoking: the frame re-arms itself through requestAnimationFrame,
      // and a Map iterator would visit that newly queued frame in this same loop.
      const frame = [...queued.values()];
      queued.clear();
      for (const callback of frame) callback(time);
    },
  };
}

describe("createFrameLoop", () => {
  it("runs every read job before every compute job before every write job", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    // Registered in the wrong order on purpose: the loop owns the order, not the caller.
    loop.job({ kind: "write", run: () => seen.push("write") });
    loop.job({ kind: "compute", run: () => seen.push("compute") });
    loop.job({ kind: "read", run: () => seen.push("read") });
    harness.fire(16);
    expect(seen).toEqual(["read", "compute", "write"]);
  });

  it("orders jobs inside a kind by beat, then by registration order", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    loop.job({ kind: "read", beat: "intent", run: () => seen.push("intent") });
    loop.job({ kind: "read", beat: "measure", run: () => seen.push("measure-1") });
    loop.job({ kind: "read", beat: "measure", run: () => seen.push("measure-2") });
    loop.job({ kind: "read", beat: "input", run: () => seen.push("input") });
    harness.fire(16);
    expect(seen).toEqual(["measure-1", "measure-2", "input", "intent"]);
  });

  it("gives a job without a beat the default beat of its kind", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    const unsubscribe = [
      loop.job({ kind: "read", beat: "input", run: () => seen.push("read-input") }),
      loop.job({ kind: "read", run: () => seen.push("read-default") }),
      loop.job({ kind: "compute", run: () => seen.push("compute-default") }),
      loop.job({ kind: "compute", beat: "curve", run: () => seen.push("compute-curve") }),
      loop.job({ kind: "write", run: () => seen.push("write-default") }),
      loop.job({ kind: "write", beat: "commit", run: () => seen.push("write-commit") }),
    ];
    harness.fire(16);
    expect(seen).toEqual([
      "read-default",
      "read-input",
      "compute-curve",
      "compute-default",
      "write-default",
      "write-commit",
    ]);
    for (const off of unsubscribe) off();
  });

  it("runs a job registered during a frame on the next frame, not in a later pass of this one", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    let registered = false;
    loop.job({
      kind: "read",
      run: () => {
        seen.push("read");
        if (registered) return;
        registered = true;
        loop.job({ kind: "compute", run: () => seen.push("late-compute") });
      },
    });
    harness.fire(16);
    expect(seen).toEqual(["read"]);
    // The registration asked for a frame, which is what makes this possible at all.
    expect(harness.pending()).toBe(1);
    harness.fire(32);
    expect(seen).toEqual(["read", "read", "late-compute"]);
  });

  it("does not skip a later job when an earlier one unsubscribes during the frame", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    const unsubscribe = loop.job({
      kind: "write",
      run: () => {
        seen.push("first");
        unsubscribe();
      },
    });
    loop.job({ kind: "write", run: () => seen.push("second") });
    harness.fire(16);
    // The snapshot the frame iterates is what makes "first" unable to skip "second".
    expect(seen).toEqual(["first", "second"]);
    expect(harness.pending()).toBe(0);
  });

  it("runs no frame when nothing asks for one", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    expect(harness.pending()).toBe(0);
    expect(loop.running).toBe(false);
    const run = vi.fn();
    const unsubscribe = loop.job({ kind: "compute", run });
    // Registering asks for one frame; it is not a standing demand, which is what keeps
    // an idle page at zero frames now that the loop has a job.
    expect(harness.pending()).toBe(1);
    harness.fire(16);
    expect(run).toHaveBeenCalledTimes(1);
    expect(harness.pending()).toBe(0);
    expect(loop.running).toBe(false);
    unsubscribe();
  });

  it("keeps delivering frames while a keepAlive is held", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const stamps: number[] = [];
    loop.job({ kind: "compute", run: (now) => stamps.push(now) });
    const release = loop.keepAlive();
    harness.fire(16);
    expect(harness.pending()).toBe(1);
    harness.fire(32);
    expect(stamps).toEqual([16, 32]);
    release();
    harness.fire(48);
    // The frame that was already scheduled still runs; nothing follows it.
    expect(stamps).toEqual([16, 32, 48]);
    expect(harness.pending()).toBe(0);
    expect(loop.running).toBe(false);
  });

  it("releases a keepAlive once, so it cannot drop another caller's hold", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const first = loop.keepAlive();
    const second = loop.keepAlive();
    first();
    first();
    harness.fire(16);
    expect(harness.pending()).toBe(1);
    second();
    harness.fire(32);
    expect(harness.pending()).toBe(0);
  });

  it("cancels the scheduled frame on dispose and makes later requests no-ops", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const run = vi.fn();
    const unsubscribe = loop.job({ kind: "read", run });
    expect(harness.pending()).toBe(1);
    loop.dispose();
    expect(harness.pending()).toBe(0);
    expect(loop.running).toBe(false);
    loop.request();
    const late = vi.fn();
    const lateUnsubscribe = loop.job({ kind: "compute", run: late });
    const release = loop.keepAlive();
    expect(harness.pending()).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(late).not.toHaveBeenCalled();
    unsubscribe();
    lateUnsubscribe();
    release();
    loop.dispose();
  });

  it("refuses a job whose kind or beat it does not know", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    // Reachable from JavaScript: a caller's kind is not type-checked at runtime.
    expect(() => loop.job({ kind: "style" as JobKind, run: () => {} })).toThrow(TypeError);
    expect(() => loop.job({ kind: "read", beat: "settle" as Beat, run: () => {} })).toThrow(TypeError);
    loop.dispose();
  });

  it("throws instead of running a job in a pass its kind does not name", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const definition: { kind: JobKind; run: () => void } = { kind: "read", run: () => {} };
    loop.job(definition);
    // A caller that lies about its kind after registration is the bug the dev assertion
    // exists to catch: the job must not quietly run in the pass it was filed under.
    definition.kind = "write";
    expect(() => harness.fire()).toThrow(/ran in the "read" pass/);
  });

  it("propagates a job's error and does not leave the loop stuck running", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    loop.job({
      kind: "compute",
      run: () => {
        throw new Error("boom");
      },
    });
    expect(() => harness.fire()).toThrow("boom");
    expect(loop.running).toBe(false);
    expect(harness.pending()).toBe(0);
    loop.dispose();
  });

  it("falls back to a 16 ms timer when the view has no requestAnimationFrame", () => {
    vi.useFakeTimers();
    const doc = { defaultView: {} } as unknown as Document;
    const loop = createFrameLoop(doc);
    const run = vi.fn();
    loop.job({ kind: "compute", run });
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(64);
    expect(run).toHaveBeenCalledTimes(1);
    loop.dispose();
  });

  it("runs scheduler callbacks after the reads and before the computes", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const seen: string[] = [];
    loop.job({ kind: "write", run: () => seen.push("write") });
    loop.job({ kind: "compute", run: () => seen.push("compute") });
    loop.job({ kind: "read", run: () => seen.push("read") });
    loop.scheduler.request(() => seen.push("callback"));
    harness.fire(16);
    // A callback only knows the clock seam, so it could write; it must not be able to
    // land a write in front of a read, and a compute must see what it produced.
    expect(seen).toEqual(["read", "callback", "compute", "write"]);
  });

  it("delivers a scheduler callback on the next frame with that frame's timestamp", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    const stamps: number[] = [];
    const callback = vi.fn((now: number) => stamps.push(now));
    loop.scheduler.request(callback);
    expect(callback).not.toHaveBeenCalled();
    harness.fire(42);
    expect(stamps).toEqual([42]);
    // The callback asked for nothing, so the frame it ran in was the last one.
    expect(harness.pending()).toBe(0);
  });

  it("cannot cancel the loop's own frame request with a scheduler handle", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    loop.request();
    const callback = vi.fn();
    const handle = loop.scheduler.request(callback);
    // Both handle spaces start at 1, so the numbers collide on purpose: the scheduler
    // keeps its own map and never hands out the loop's private request.
    expect(handle).toBe(1);
    loop.scheduler.cancel(handle);
    expect(harness.pending()).toBe(1);
    harness.fire(16);
    expect(callback).not.toHaveBeenCalled();
  });

  it("ignores a cancel for a handle it never handed out", () => {
    const harness = createHarness();
    const loop = createFrameLoop(harness.doc);
    expect(() => loop.scheduler.cancel(999)).not.toThrow();
    const run = vi.fn();
    loop.job({ kind: "read", run });
    harness.fire(16);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("createManualFrameLoop", () => {
  it("delivers frames in 16 ms steps and lands exactly on the requested time", () => {
    const loop = createManualFrameLoop();
    const stamps: number[] = [];
    loop.job({
      kind: "compute",
      run: (now) => {
        stamps.push(now);
        // What an animating track does: ask for the next frame from inside its own job.
        loop.request();
      },
    });
    loop.advance(100);
    expect(stamps).toEqual([16, 32, 48, 64, 80, 96, 100]);
    expect(loop.stats.frames).toBe(7);
    expect(loop.scheduler.now()).toBe(100);
  });

  it("runs nothing when nothing asked for a frame, and still moves the clock", () => {
    const loop = createManualFrameLoop();
    loop.advance(48);
    expect(loop.stats.frames).toBe(0);
    expect(loop.scheduler.now()).toBe(48);
    const run = vi.fn();
    loop.job({ kind: "compute", run });
    loop.advance(48);
    // Registration asked for exactly one frame; the settled loop then sleeps.
    expect(loop.stats.frames).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("runs the same read, compute, write pipeline as the real loop", () => {
    const loop = createManualFrameLoop();
    const seen: string[] = [];
    loop.job({ kind: "write", run: () => seen.push("write") });
    loop.job({ kind: "compute", run: () => seen.push("compute") });
    loop.job({ kind: "read", run: () => seen.push("read") });
    loop.advance(16);
    expect(seen).toEqual(["read", "compute", "write"]);
  });

  it("rejects a negative or non-finite duration", () => {
    const loop = createManualFrameLoop();
    expect(() => loop.advance(-1)).toThrow(RangeError);
    expect(() => loop.advance(Number.NaN)).toThrow(RangeError);
    expect(() => loop.advance(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("stops delivering frames after dispose", () => {
    const loop = createManualFrameLoop();
    const run = vi.fn();
    loop.job({ kind: "read", run });
    loop.request();
    loop.dispose();
    loop.advance(64);
    expect(run).not.toHaveBeenCalled();
    expect(loop.stats.frames).toBe(0);
    expect(loop.running).toBe(false);
  });
});
