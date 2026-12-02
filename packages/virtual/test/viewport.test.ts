// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { observeViewport } from "../src/live/index";
import type { Scheduler } from "@bevelo/runtime";
import type { ViewportFacts } from "../src/live/index";

interface TestScheduler extends Scheduler {
  advance(ms: number): void;
  pending(): number;
}

function createTestScheduler(): TestScheduler {
  let now = 0;
  let nextHandle = 1;
  const queue = new Map<number, (now: number) => void>();
  return {
    now: () => now,
    request(callback) {
      const handle = nextHandle;
      nextHandle += 1;
      queue.set(handle, callback);
      return handle;
    },
    cancel(handle) {
      queue.delete(handle);
    },
    advance(ms) {
      now += ms;
      const due = [...queue.values()];
      queue.clear();
      for (const callback of due) callback(now);
    },
    pending: () => queue.size,
  };
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  disconnected = false;
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

const originalResizeObserver = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;

function scroller(): HTMLDivElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientHeight", {
    value: 200,
    configurable: true,
    writable: true,
  });
  element.scrollTop = 0;
  return element;
}

beforeEach(() => {
  FakeResizeObserver.instances = [];
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
});

afterEach(() => {
  if (originalResizeObserver === undefined) {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  } else {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = originalResizeObserver;
  }
});

describe("observeViewport", () => {
  it("batches a burst of scroll events and reports plain facts", () => {
    const element = scroller();
    const scheduler = createTestScheduler();
    const frames: ViewportFacts[] = [];
    const stop = observeViewport(element, {
      scheduler,
      onViewport: (facts) => frames.push(facts),
    });

    element.scrollTop = 64;
    element.dispatchEvent(new Event("scroll"));
    element.scrollTop = 96;
    element.dispatchEvent(new Event("scroll"));
    expect(frames).toEqual([]);

    scheduler.advance(16);
    expect(frames).toEqual([
      { scrollTop: 96, viewportHeight: 200, scrollLeft: 0, viewportWidth: 0 },
    ]);
    stop();
  });

  it("reports a resize immediately and stops cleanly", () => {
    const element = scroller();
    const scheduler = createTestScheduler();
    const frames: ViewportFacts[] = [];
    const stop = observeViewport(element, {
      scheduler,
      onViewport: (facts) => frames.push(facts),
    });
    const observer = FakeResizeObserver.instances[0];

    element.scrollTop = 20;
    observer?.trigger();
    expect(frames).toEqual([
      { scrollTop: 20, viewportHeight: 200, scrollLeft: 0, viewportWidth: 0 },
    ]);

    stop();
    expect(observer?.disconnected).toBe(true);
    element.dispatchEvent(new Event("scroll"));
    scheduler.advance(16);
    expect(frames).toHaveLength(1);
    expect(scheduler.pending()).toBe(0);
  });
});
