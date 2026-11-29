// @vitest-environment jsdom
import { describe, expect, it, vi } from "vite-plus/test";
import { createVirtualizer } from "../src/dom";
import { computeRange } from "../src/range";
import type { Scheduler } from "../src/dom";

/** A scheduler that never fires on its own: the test drives every frame. */
function manual(): Scheduler & { flush(): void } {
  let id = 0;
  const live = new Map<number, (now: number) => void>();
  return {
    now: () => 0,
    request(callback: (time: number) => void) {
      id += 1;
      live.set(id, callback);
      return id;
    },
    cancel(handle: number) {
      live.delete(handle);
    },
    flush() {
      const pending = [...live.values()];
      live.clear();
      for (const callback of pending) callback(0);
    },
  } as unknown as Scheduler & { flush(): void };
}

/** A scroller whose rows are real elements with settable heights. */
function scroller(_count: number): {
  root: HTMLElement;
  row(index: number, height: number): HTMLElement;
} {
  const root = document.createElement("div");
  Object.defineProperty(root, "clientHeight", { configurable: true, value: 100 });
  Object.defineProperty(root, "scrollTop", { configurable: true, writable: true, value: 0 });
  document.body.append(root);
  return {
    root,
    row(index, height) {
      const element = document.createElement("div");
      element.dataset["index"] = String(index);
      Object.defineProperty(element, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ x: 0, y: 0, width: 100, height, top: 0, left: 0, right: 100, bottom: height }),
      });
      root.append(element);
      return element;
    },
  };
}

describe("dynamic sizes", () => {
  it("counts a measured row instead of its estimate", () => {
    const scheduler = manual();
    const surface = scroller(100);
    const ranges: number[] = [];
    const virtualizer = createVirtualizer(surface.root, {
      count: 100,
      itemSize: 20,
      onRange: (range) => ranges.push(range.end),
      scheduler,
    });
    // Ten estimated rows fit 100px. Then one real row is 60px tall: the window must shrink.
    virtualizer.update();
    const firstEnd = ranges[ranges.length - 1] as number;
    const row = surface.row(0, 60);
    virtualizer.measureElement(row);
    const secondEnd = ranges[ranges.length - 1] as number;
    expect(virtualizer.sizeOf(0)).toBe(60);
    expect(secondEnd).toBeLessThan(firstEnd);
    virtualizer.destroy();
  });

  it("ignores an element with no data-index", () => {
    const scheduler = manual();
    const surface = scroller(10);
    const virtualizer = createVirtualizer(surface.root, {
      count: 10,
      itemSize: 20,
      onRange: () => undefined,
      scheduler,
    });
    const stray = document.createElement("div");
    surface.root.append(stray);
    expect(() => virtualizer.measureElement(stray)).not.toThrow();
    expect(virtualizer.sizeOf(0)).toBeUndefined();
    virtualizer.destroy();
  });

  it("measures the same element once", () => {
    const scheduler = manual();
    const surface = scroller(10);
    const onRange = vi.fn();
    const virtualizer = createVirtualizer(surface.root, {
      count: 10,
      itemSize: 20,
      onRange,
      scheduler,
    });
    const row = surface.row(3, 30);
    virtualizer.measureElement(row);
    const after = onRange.mock.calls.length;
    virtualizer.measureElement(row);
    // A second call on the same element is a no-op: the observer is already there.
    expect(onRange.mock.calls.length).toBe(after);
    virtualizer.destroy();
  });

  it("clears its measurements on destroy", () => {
    const scheduler = manual();
    const surface = scroller(10);
    const virtualizer = createVirtualizer(surface.root, {
      count: 10,
      itemSize: 20,
      onRange: () => undefined,
      scheduler,
    });
    virtualizer.measureElement(surface.row(0, 55));
    expect(virtualizer.sizeOf(0)).toBe(55);
    virtualizer.destroy();
    expect(virtualizer.sizeOf(0)).toBeUndefined();
  });
});

describe("lanes", () => {
  it("a row is as tall as its tallest item", () => {
    const sizes = [10, 40, 20];
    const range = computeRange({
      count: 3,
      scroll: 0,
      viewport: 1000,
      estimate: (index) => sizes[index] ?? 10,
      lanes: 3,
    });
    // One row, 40 tall: the tallest of 10, 40 and 20.
    expect(range.total).toBe(40);
  });

  it("three lanes turn nine items into three rows", () => {
    const range = computeRange({
      count: 9,
      scroll: 0,
      viewport: 25,
      estimate: () => 10,
      lanes: 3,
    });
    // Three rows of 10. A 25px viewport shows rows 0 and 1 plus the start of row 2, so the
    // visible items end at index 7 (the second member of row 2). The window is snapped to
    // row boundaries, so row 2 renders whole: a window ending at item 7 left a hole in the
    // row's third lane until the next scroll event, which was a real defect.
    expect(range.total).toBe(30);
    expect(range.start).toBe(0);
    expect(range.end).toBe(9);
    expect(range.offset).toBe(0);
    expect(range.size).toBe(30);
  });

  it("a window that starts mid-row starts at the row", () => {
    // Nine items of 10 in three lanes: rows at 0, 10 and 20. Scrolling to 15 with no
    // overscan lands inside row 1, whose first item is index 3. The viewport covers
    // 15..25, which reaches into row 2, so the window is rows 1 and 2.
    const range = computeRange({ count: 9, scroll: 15, viewport: 10, estimate: () => 10, lanes: 3, overscan: 0 });
    expect(range.start).toBe(3);
    // The offset is row 1's start, which is what a renderer translates by.
    expect(range.offset).toBe(10);
    expect(range.end).toBe(9);
    expect(range.size).toBe(20);
  });

  it("an overscanned window still spans whole rows", () => {
    const range = computeRange({ count: 9, scroll: 15, viewport: 10, estimate: () => 10, lanes: 3, overscan: 1 });
    expect(range.start).toBe(0);
    expect(range.end).toBe(9);
    expect(range.offset).toBe(0);
  });

  it("a partial last row still ends the list", () => {
    const range = computeRange({
      count: 7,
      scroll: 0,
      viewport: 1000,
      estimate: () => 10,
      lanes: 3,
    });
    // Three rows: 3 + 3 + 1.
    expect(range.total).toBe(30);
  });

  it("lane count of one is the plain list", () => {
    const plain = computeRange({ count: 5, scroll: 0, viewport: 1000, estimate: () => 10 });
    const explicit = computeRange({ count: 5, scroll: 0, viewport: 1000, estimate: () => 10, lanes: 1 });
    expect(explicit).toEqual(plain);
  });

  it("a broken lane count falls back to one", () => {
    for (const lanes of [0, -3, Number.NaN, 1.7]) {
      const range = computeRange({ count: 5, scroll: 0, viewport: 1000, estimate: () => 10, lanes });
      expect(range.total).toBeGreaterThan(0);
    }
  });
});
