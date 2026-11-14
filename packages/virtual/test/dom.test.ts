// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createVirtualizer } from "../src/index";
import type { Range, Scheduler, VirtualizerOptions } from "../src/index";

interface TestScheduler extends Scheduler {
  advance(ms: number): void;
  pending(): number;
  readonly canceled: number[];
}

function createTestScheduler(): TestScheduler {
  let now = 0;
  let nextHandle = 1;
  const queue = new Map<number, (now: number) => void>();
  const canceled: number[] = [];
  return {
    canceled,
    now: () => now,
    request(callback) {
      const handle = nextHandle;
      nextHandle += 1;
      queue.set(handle, callback);
      return handle;
    },
    cancel(handle) {
      canceled.push(handle);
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
  readonly observed: Element[] = [];
  disconnected = false;
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(target: Element): void {
    this.observed.splice(this.observed.indexOf(target), 1);
  }

  disconnect(): void {
    this.disconnected = true;
  }

  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

const originalResizeObserver = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;

function latestObserver(): FakeResizeObserver {
  const observer = FakeResizeObserver.instances.at(-1);
  if (observer === undefined) throw new Error("no ResizeObserver was created");
  return observer;
}

function createScroller(viewportHeight: number): HTMLDivElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientHeight", {
    value: viewportHeight,
    configurable: true,
    writable: true,
  });
  element.scrollTop = 0;
  return element;
}

function rescope(element: HTMLElement, viewportHeight: number): void {
  Object.defineProperty(element, "clientHeight", {
    value: viewportHeight,
    configurable: true,
    writable: true,
  });
}

function scroll(element: HTMLElement): void {
  element.dispatchEvent(new Event("scroll"));
}

interface Harness {
  readonly element: HTMLDivElement;
  readonly scheduler: TestScheduler;
  readonly ranges: Range[];
  readonly virtualizer: ReturnType<typeof createVirtualizer>;
}

function createHarness(
  overrides: Partial<Omit<VirtualizerOptions, "onRange" | "scheduler" | "overscan">> = {},
  viewportHeight = 200,
  overscan: number | "default" = 0,
): Harness {
  const element = createScroller(viewportHeight);
  const scheduler = createTestScheduler();
  const ranges: Range[] = [];
  const virtualizer = createVirtualizer(element, {
    count: overrides.count ?? 100,
    itemSize: overrides.itemSize ?? 50,
    ...(overscan === "default" ? {} : { overscan }),
    ...(overrides.measured === undefined ? {} : { measured: overrides.measured }),
    onRange: (range) => ranges.push(range),
    scheduler,
  });
  return { element, scheduler, ranges, virtualizer };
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

describe("createVirtualizer", () => {
  it("does not emit from the constructor and emits on update", () => {
    const harness = createHarness();
    expect(harness.ranges).toHaveLength(0);
    harness.virtualizer.update();
    expect(harness.ranges).toHaveLength(1);
    expect(harness.ranges[0]).toEqual({ start: 0, end: 4, offset: 0, size: 200, total: 5000 });
  });

  it("does not repeat an unchanged range", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.update();
    expect(harness.ranges).toHaveLength(1);
  });

  it("batches a burst of scroll events into one callback", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    expect(harness.ranges).toHaveLength(1);

    harness.element.scrollTop = 500;
    scroll(harness.element);
    scroll(harness.element);
    scroll(harness.element);
    expect(harness.ranges).toHaveLength(1);
    expect(harness.scheduler.pending()).toBe(1);

    harness.scheduler.advance(16);
    expect(harness.ranges).toHaveLength(2);
    expect(harness.ranges[1]).toEqual({ start: 10, end: 14, offset: 500, size: 200, total: 5000 });
    expect(harness.scheduler.pending()).toBe(0);
  });

  it("reads the final scroll position when the frame runs", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.element.scrollTop = 100;
    scroll(harness.element);
    harness.element.scrollTop = 500;
    scroll(harness.element);
    harness.scheduler.advance(16);
    expect(harness.ranges).toHaveLength(2);
    expect(harness.ranges[1]?.start).toBe(10);
  });

  it("does not report a range that did not change", () => {
    const harness = createHarness({}, 199);
    harness.virtualizer.update();
    harness.element.scrollTop = 1; // within item 0; bottom still lands in item 3
    scroll(harness.element);
    harness.scheduler.advance(16);
    expect(harness.ranges).toHaveLength(1);
  });

  it("recomputes on resize without waiting for a frame", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    expect(latestObserver().observed).toContain(harness.element);

    harness.element.scrollTop = 500;
    rescope(harness.element, 400);
    latestObserver().trigger();

    expect(harness.ranges).toHaveLength(2);
    expect(harness.ranges[1]).toEqual({ start: 10, end: 18, offset: 500, size: 400, total: 5000 });
  });

  it("honours the overscan option", () => {
    const harness = createHarness({ count: 10, itemSize: 50 }, 100, 2);
    harness.virtualizer.update();
    expect(harness.ranges[0]).toEqual({ start: 0, end: 4, offset: 0, size: 200, total: 500 });
  });

  it("uses the default overscan", () => {
    const harness = createHarness({ count: 10, itemSize: 50 }, 100, "default");
    harness.virtualizer.update();
    expect(harness.ranges[0]).toEqual({ start: 0, end: 3, offset: 0, size: 150, total: 500 });
  });

  it("prefers measured sizes over the estimate", () => {
    const harness = createHarness({
      count: 3,
      itemSize: 50,
      measured: (index) => (index === 0 ? 100 : undefined),
    }, 100);
    harness.virtualizer.update();
    expect(harness.ranges[0]).toEqual({ start: 0, end: 1, offset: 0, size: 100, total: 200 });
  });

  it("reads count through a function so data can change", () => {
    let count = 10;
    const harness = createHarness({ count: () => count, itemSize: 50 }, 100);
    harness.virtualizer.update();
    expect(harness.ranges[0]?.end).toBe(2);

    count = 0;
    harness.virtualizer.update();
    expect(harness.ranges.at(-1)).toEqual({ start: 0, end: 0, offset: 0, size: 0, total: 0 });

    count = 3;
    harness.virtualizer.update();
    expect(harness.ranges.at(-1)?.total).toBe(150);
  });

  it("renders one item when the viewport has no height", () => {
    const harness = createHarness({ count: 10, itemSize: 50 }, 0);
    harness.virtualizer.update();
    expect(harness.ranges[0]).toEqual({ start: 0, end: 1, offset: 0, size: 50, total: 500 });
  });

  it("scrolls an item to the start of the viewport", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.scrollToIndex(10);
    expect(harness.element.scrollTop).toBe(500);
    expect(harness.ranges.at(-1)).toEqual({ start: 10, end: 14, offset: 500, size: 200, total: 5000 });
  });

  it("centres an item in the viewport", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.scrollToIndex(10, "center");
    expect(harness.element.scrollTop).toBe(425);
    expect(harness.ranges.at(-1)).toEqual({ start: 8, end: 13, offset: 400, size: 250, total: 5000 });
  });

  it("puts an item at the end of the viewport", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.scrollToIndex(10, "end");
    expect(harness.element.scrollTop).toBe(350);
    expect(harness.ranges.at(-1)).toEqual({ start: 7, end: 11, offset: 350, size: 200, total: 5000 });
  });

  it("clamps scrollToIndex to the list and the scrollable range", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.scrollToIndex(10_000);
    expect(harness.element.scrollTop).toBe(4800);
    expect(harness.ranges.at(-1)).toEqual({ start: 96, end: 100, offset: 4800, size: 200, total: 5000 });

    harness.virtualizer.scrollToIndex(-5);
    expect(harness.element.scrollTop).toBe(0);
  });

  it("does nothing for an empty list", () => {
    const harness = createHarness({ count: 0, itemSize: 50 });
    harness.virtualizer.scrollToIndex(3);
    expect(harness.element.scrollTop).toBe(0);
    harness.virtualizer.update();
    expect(harness.ranges.at(-1)).toEqual({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
  });

  it("stops listening after destroy", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.virtualizer.destroy();
    expect(latestObserver().disconnected).toBe(true);

    harness.element.scrollTop = 500;
    scroll(harness.element);
    harness.scheduler.advance(16);
    expect(harness.ranges).toHaveLength(1);

    harness.virtualizer.update();
    expect(harness.ranges).toHaveLength(1);
  });

  it("cancels a pending frame on destroy", () => {
    const harness = createHarness();
    harness.virtualizer.update();
    harness.element.scrollTop = 500;
    scroll(harness.element);
    expect(harness.scheduler.pending()).toBe(1);

    harness.virtualizer.destroy();
    expect(harness.scheduler.canceled).toHaveLength(1);
    harness.scheduler.advance(16);
    expect(harness.ranges).toHaveLength(1);
  });

  it("keeps working without ResizeObserver", () => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    const harness = createHarness();
    harness.virtualizer.update();
    expect(harness.ranges).toHaveLength(1);

    harness.element.scrollTop = 500;
    scroll(harness.element);
    harness.scheduler.advance(16);
    expect(harness.ranges.at(-1)?.start).toBe(10);
    harness.virtualizer.destroy();
  });

  it("passes all ranges through one scheduler frame per burst", () => {
    const harness = createHarness({}, 100);
    harness.virtualizer.update();
    for (const top of [0, 100, 200, 300, 400]) {
      harness.element.scrollTop = top;
      scroll(harness.element);
      harness.scheduler.advance(16);
    }
    expect(harness.ranges).toHaveLength(5);
    expect(harness.ranges.map((range) => range.start)).toEqual([0, 2, 4, 6, 8]);
  });
});