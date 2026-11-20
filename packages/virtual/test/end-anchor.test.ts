// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createVirtualizer } from "../src/index";
import type { Range, Scheduler, VirtualizerOptions } from "../src/index";

interface TestScheduler extends Scheduler {
  advance(ms: number): void;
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
  };
}

const originalResizeObserver = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;

beforeEach(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = undefined;
});

afterEach(() => {
  if (originalResizeObserver === undefined) {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  } else {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = originalResizeObserver;
  }
});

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

interface Harness {
  readonly element: HTMLDivElement;
  readonly scheduler: TestScheduler;
  readonly virtualizer: ReturnType<typeof createVirtualizer>;
  setCount(count: number): void;
}

function createHarness(
  overrides: Partial<Omit<VirtualizerOptions, "onRange" | "scheduler">> = {},
  viewportHeight = 200,
): Harness {
  const element = createScroller(viewportHeight);
  const scheduler = createTestScheduler();
  const ranges: Range[] = [];
  let count = typeof overrides.count === "number" ? overrides.count : 100;
  const virtualizer = createVirtualizer(element, {
    count: () => count,
    itemSize: overrides.itemSize ?? 50,
    ...(overrides.measured === undefined ? {} : { measured: overrides.measured }),
    ...(overrides.getItemKey === undefined ? {} : { getItemKey: overrides.getItemKey }),
    ...(overrides.scrollMargin === undefined ? {} : { scrollMargin: overrides.scrollMargin }),
    ...(overrides.scrollPaddingEnd === undefined
      ? {}
      : { scrollPaddingEnd: overrides.scrollPaddingEnd }),
    ...(overrides.anchorTo === undefined ? {} : { anchorTo: overrides.anchorTo }),
    ...(overrides.followOnAppend === undefined
      ? {}
      : { followOnAppend: overrides.followOnAppend }),
    ...(overrides.scrollEndThreshold === undefined
      ? {}
      : { scrollEndThreshold: overrides.scrollEndThreshold }),
    onRange: (range) => ranges.push(range),
    scheduler,
  });
  return {
    element,
    scheduler,
    virtualizer,
    setCount(next: number) {
      count = next;
    },
  };
}

/** 10 rows of 50px in a 200px viewport: total 500, scrollable 300. */
function chatHarness(overrides: Parameters<typeof createHarness>[0] = {}): Harness {
  return createHarness({ count: 10, itemSize: 50, ...overrides });
}

describe("getDistanceFromEnd / isAtEnd / scrollToEnd", () => {
  it("reports the pixel distance to the end and whether it is within threshold", () => {
    const harness = chatHarness();
    harness.virtualizer.update();
    expect(harness.virtualizer.getTotalSize()).toBe(500);
    expect(harness.virtualizer.getDistanceFromEnd()).toBe(300);
    expect(harness.virtualizer.isAtEnd()).toBe(false);

    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);
    expect(harness.virtualizer.getDistanceFromEnd()).toBe(0);
    expect(harness.virtualizer.isAtEnd()).toBe(true);
  });

  it("honours scrollEndThreshold and an explicit isAtEnd threshold", () => {
    const harness = chatHarness({ scrollEndThreshold: 50 });
    harness.virtualizer.update();
    harness.element.scrollTop = 260; // 40px from the end
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);
    expect(harness.virtualizer.isAtEnd()).toBe(true);
    expect(harness.virtualizer.isAtEnd(10)).toBe(false);
    expect(harness.virtualizer.isAtEnd(100)).toBe(true);
  });

  it("scrollToEnd lands on the scrollable maximum, including scrollPaddingEnd", () => {
    const harness = chatHarness({ scrollPaddingEnd: 20 });
    harness.virtualizer.update();
    harness.virtualizer.scrollToEnd();
    expect(harness.element.scrollTop).toBe(320);
    expect(harness.virtualizer.isAtEnd()).toBe(true);
  });
});

describe("followOnAppend", () => {
  it("scrolls to the new end when items are appended while pinned", () => {
    const harness = chatHarness({ followOnAppend: true });
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);
    expect(harness.virtualizer.isAtEnd()).toBe(true);

    harness.setCount(12);
    harness.virtualizer.update();
    // 12 rows: total 600, scrollable 400.
    expect(harness.element.scrollTop).toBe(400);
    expect(harness.virtualizer.isAtEnd()).toBe(true);
  });

  it("does not follow when the reader scrolled away from the end", () => {
    const harness = chatHarness({ followOnAppend: true });
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);
    // The reader scrolls back up into history.
    harness.element.scrollTop = 0;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    harness.setCount(12);
    harness.virtualizer.update();
    expect(harness.element.scrollTop).toBe(0);
  });

  it("does not follow without the option, even at the end", () => {
    const harness = chatHarness();
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    harness.setCount(12);
    harness.virtualizer.update();
    expect(harness.element.scrollTop).toBe(300);
    expect(harness.virtualizer.isAtEnd()).toBe(false);
  });

  it("an explicit scrollToIndex in the same update wins over the follow", () => {
    const harness = chatHarness({ followOnAppend: true });
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    harness.setCount(12);
    // "Jump to top" semantics: the host scrolls away in the same beat the data lands.
    harness.virtualizer.scrollToIndex(0);
    expect(harness.element.scrollTop).toBe(0);
  });

  it("followOnAppend 'smooth' routes through Element.scrollTo when present", () => {
    const harness = chatHarness({ followOnAppend: "smooth" });
    const calls: { top: number | undefined; behavior: string | undefined }[] = [];
    harness.element.scrollTo = ((options?: ScrollToOptions) => {
      calls.push({ top: options?.top, behavior: options?.behavior });
      harness.element.scrollTop = options?.top ?? 0;
    }) as typeof harness.element.scrollTo;

    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    harness.setCount(12);
    harness.virtualizer.update();
    expect(calls).toEqual([{ top: 400, behavior: "smooth" }]);
    expect(harness.element.scrollTop).toBe(400);
  });
});

describe("anchorTo: 'end'", () => {
  it("keeps the end pinned when the last row measures taller", () => {
    const harness = chatHarness({ anchorTo: "end" });
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);
    expect(harness.virtualizer.isAtEnd()).toBe(true);

    // Row 9 reports 150px instead of the 50px estimate: total 500 -> 600.
    const row = document.createElement("div");
    row.dataset["index"] = "9";
    row.getBoundingClientRect = () =>
      ({ height: 150, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    harness.virtualizer.measureElement(row);

    expect(harness.element.scrollTop).toBe(400);
    expect(harness.virtualizer.isAtEnd()).toBe(true);
  });

  it("does not pin on resize for the default 'start' anchor", () => {
    const harness = chatHarness();
    harness.virtualizer.update();
    harness.element.scrollTop = 300;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    const row = document.createElement("div");
    row.dataset["index"] = "9";
    row.getBoundingClientRect = () =>
      ({ height: 150, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    harness.virtualizer.measureElement(row);

    expect(harness.element.scrollTop).toBe(300);
    expect(harness.virtualizer.isAtEnd()).toBe(false);
  });

  it("does not pin a resize when the reader is not at the end", () => {
    const harness = chatHarness({ anchorTo: "end" });
    harness.virtualizer.update();
    harness.element.scrollTop = 100;
    harness.element.dispatchEvent(new Event("scroll"));
    harness.scheduler.advance(16);

    const row = document.createElement("div");
    row.dataset["index"] = "9";
    row.getBoundingClientRect = () =>
      ({ height: 150, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    harness.virtualizer.measureElement(row);

    expect(harness.element.scrollTop).toBe(100);
  });
});
