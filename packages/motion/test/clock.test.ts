import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualScheduler, createScheduler } from "../src/clock";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createManualScheduler", () => {
  it("starts at zero and only moves when advanced", () => {
    const scheduler = createManualScheduler();
    expect(scheduler.now()).toBe(0);
    scheduler.advance(48);
    expect(scheduler.now()).toBe(48);
    scheduler.advance(0);
    expect(scheduler.now()).toBe(48);
  });

  it("delivers one frame per 16ms instead of batching a whole advance", () => {
    const scheduler = createManualScheduler();
    const frames: number[] = [];
    const loop = (now: number): void => {
      frames.push(now);
      scheduler.request(loop);
    };
    scheduler.request(loop);
    scheduler.advance(48);
    expect(frames).toEqual([16, 32, 48]);
  });

  it("lands the last frame exactly on the target time", () => {
    const scheduler = createManualScheduler();
    const frames: number[] = [];
    const loop = (now: number): void => {
      frames.push(now);
      scheduler.request(loop);
    };
    scheduler.request(loop);
    scheduler.advance(100);
    expect(frames).toEqual([16, 32, 48, 64, 80, 96, 100]);
  });

  it("runs a request made during a frame on the next frame", () => {
    const scheduler = createManualScheduler();
    const frames: number[] = [];
    const first = (now: number): void => {
      frames.push(now);
      scheduler.request((next) => frames.push(next));
    };
    scheduler.request(first);
    scheduler.advance(16);
    expect(frames).toEqual([16]);
    scheduler.advance(16);
    expect(frames).toEqual([16, 32]);
  });

  it("gives every callback in the same frame the same timestamp, in request order", () => {
    const scheduler = createManualScheduler();
    const seen: string[] = [];
    scheduler.request((now) => seen.push(`a@${now}`));
    scheduler.request((now) => seen.push(`b@${now}`));
    scheduler.advance(16);
    expect(seen).toEqual(["a@16", "b@16"]);
  });

  it("stops a cancelled request but still moves the clock", () => {
    const scheduler = createManualScheduler();
    const callback = vi.fn();
    const handle = scheduler.request(callback);
    scheduler.cancel(handle);
    scheduler.advance(16);
    expect(callback).not.toHaveBeenCalled();
    expect(scheduler.now()).toBe(16);
  });

  it("honours a cancel issued from inside the same frame", () => {
    const scheduler = createManualScheduler();
    const second = vi.fn();
    let other = 0;
    // The canceller runs first, then cancels the other callback queued in the
    // same frame, so registration order matters.
    scheduler.request(() => scheduler.cancel(other));
    other = scheduler.request(second);
    scheduler.advance(16);
    expect(second).not.toHaveBeenCalled();
  });

  it("treats an unknown or repeated cancel as a no-op", () => {
    const scheduler = createManualScheduler();
    expect(() => scheduler.cancel(999)).not.toThrow();
    const callback = vi.fn();
    const handle = scheduler.request(callback);
    scheduler.cancel(handle);
    expect(() => scheduler.cancel(handle)).not.toThrow();
    scheduler.advance(16);
    expect(callback).not.toHaveBeenCalled();
  });

  it("rejects a negative or non-finite advance", () => {
    const scheduler = createManualScheduler();
    expect(() => scheduler.advance(-1)).toThrow(RangeError);
    expect(() => scheduler.advance(Number.NaN)).toThrow(RangeError);
    expect(() => scheduler.advance(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(scheduler.now()).toBe(0);
  });
});

describe("createScheduler", () => {
  it("reports a finite, non-decreasing time", () => {
    const scheduler = createScheduler();
    const first = scheduler.now();
    expect(Number.isFinite(first)).toBe(true);
    expect(scheduler.now()).toBeGreaterThanOrEqual(first);
  });

  it("falls back to a timer when requestAnimationFrame is missing", () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);
    vi.useFakeTimers();
    const scheduler = createScheduler();
    const frames: number[] = [];
    scheduler.request((now) => frames.push(now));
    vi.advanceTimersByTime(15);
    expect(frames).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(frames).toHaveLength(1);
    expect(Number.isFinite(frames[0])).toBe(true);
  });

  it("cancels the fallback timer", () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);
    vi.useFakeTimers();
    const scheduler = createScheduler();
    const callback = vi.fn();
    scheduler.cancel(scheduler.request(callback));
    vi.advanceTimersByTime(64);
    expect(callback).not.toHaveBeenCalled();
  });

  it("uses requestAnimationFrame when it exists and passes its timestamp through", () => {
    const pending: Array<(time: number) => void> = [];
    const cancelFrame = vi.fn();
    const requestFrame = vi.fn((callback: (time: number) => void) => {
      pending.push(callback);
      return 42;
    });
    vi.stubGlobal("requestAnimationFrame", requestFrame);
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);

    const scheduler = createScheduler();
    const frames: number[] = [];
    const handle = scheduler.request((now) => frames.push(now));
    expect(handle).not.toBe(42);
    expect(requestFrame).toHaveBeenCalledTimes(1);

    pending.shift()?.(123.5);
    expect(frames).toEqual([123.5]);
    expect(cancelFrame).not.toHaveBeenCalled();
  });

  it("cancels the underlying animation frame, not its own handle", () => {
    const pending: Array<(time: number) => void> = [];
    const cancelFrame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => {
      pending.push(callback);
      return 42;
    });
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);

    const scheduler = createScheduler();
    const callback = vi.fn();
    const handle = scheduler.request(callback);
    scheduler.cancel(handle);
    expect(cancelFrame).toHaveBeenCalledWith(42);
    expect(callback).not.toHaveBeenCalled();
    expect(pending).toHaveLength(1);
  });
});
