// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { createVirtualizer } from "../src/index";
import type { Range, Scheduler, VirtualizerOptions } from "../src/index";

const scheduler: Scheduler = { now: () => 0, request: (callback) => { callback(0); return 0; }, cancel: () => undefined };

interface Surface extends HTMLDivElement {
  scrollHeight: number;
}

/** A scroller with both axes settable, since jsdom implements neither as a real layout box. */
function surface(size: { height?: number; width?: number } = {}): Surface {
  const element = document.createElement("div") as Surface;
  Object.defineProperty(element, "clientHeight", { configurable: true, value: size.height ?? 100 });
  Object.defineProperty(element, "clientWidth", { configurable: true, value: size.width ?? 100 });
  for (const axis of ["scrollTop", "scrollLeft"] as const) {
    let value = 0;
    Object.defineProperty(element, axis, {
      configurable: true,
      get: () => value,
      set: (next: number) => {
        value = next;
      },
    });
  }
  document.body.append(element);
  return element;
}

function make(element: HTMLElement, overrides: Partial<VirtualizerOptions> = {}, ranges: Range[] = []) {
  return createVirtualizer(element, {
    count: 100,
    itemSize: 50,
    overscan: 0,
    onRange: (range) => ranges.push(range),
    scheduler,
    ...overrides,
  });
}

describe("horizontal", () => {
  it("windows on the width and scrollLeft", () => {
    const element = surface({ width: 200 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { horizontal: true }, ranges);
    virtualizer.update();
    // 200px of 50px columns is four of them, and `total` is the same 5,000 as a vertical list.
    expect(ranges.at(-1)).toEqual({ start: 0, end: 4, offset: 0, size: 200, total: 5000 });

    element.scrollLeft = 250;
    element.dispatchEvent(new Event("scroll"));
    expect(ranges.at(-1)).toEqual({ start: 5, end: 9, offset: 250, size: 200, total: 5000 });
    virtualizer.destroy();
  });

  it("ignores scrollTop", () => {
    const element = surface({ width: 200, height: 50 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { horizontal: true }, ranges);
    virtualizer.update();
    element.scrollTop = 900;
    element.dispatchEvent(new Event("scroll"));
    expect(ranges).toHaveLength(1);
    virtualizer.destroy();
  });

  it("scrolls an item into view on the horizontal axis", () => {
    const element = surface({ width: 200 });
    const virtualizer = make(element, { horizontal: true });
    virtualizer.scrollToIndex(10);
    expect(element.scrollLeft).toBe(500);
    expect(element.scrollTop).toBe(0);
    virtualizer.destroy();
  });

  it("measures element width along the horizontal axis", () => {
    const element = surface({ width: 200, height: 80 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { horizontal: true, count: 10, itemSize: 50 }, ranges);
    virtualizer.update();

    const col = document.createElement("div");
    col.dataset["index"] = "0";
    Object.defineProperty(col, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 120, height: 40, top: 0, left: 0, right: 120, bottom: 40 }),
    });
    virtualizer.measureElement(col);
    expect(virtualizer.sizeOf(0)).toBe(120);
    expect(virtualizer.offsetOf(1)).toBe(120);
    virtualizer.destroy();
  });
});

describe("scrollMargin", () => {
  it("reads the scroll position relative to the list", () => {
    const element = surface({ height: 100 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { scrollMargin: 200 }, ranges);
    // 250 in the scroller is 50 into the list, which is item 1.
    element.scrollTop = 250;
    virtualizer.update();
    expect(ranges.at(-1)?.start).toBe(1);
    expect(ranges.at(-1)?.offset).toBe(50);
    virtualizer.destroy();
  });

  it("accepts a reader, so a moving header is re-read", () => {
    const element = surface({ height: 100 });
    const ranges: Range[] = [];
    let margin = 0;
    const virtualizer = make(element, { scrollMargin: () => margin }, ranges);
    element.scrollTop = 250;
    virtualizer.update();
    expect(ranges.at(-1)?.start).toBe(5);
    margin = 200;
    virtualizer.update();
    expect(ranges.at(-1)?.start).toBe(1);
    virtualizer.destroy();
  });

  it("adds the margin back when scrolling to an offset", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { scrollMargin: 200 });
    virtualizer.scrollToOffset(500);
    // The scroller is in content coordinates: 200 of chrome, then 500 into the list.
    expect(element.scrollTop).toBe(700);
    virtualizer.destroy();
  });

  it("scrollToOffset without a margin is the raw offset", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element);
    virtualizer.scrollToOffset(500);
    expect(element.scrollTop).toBe(500);
    virtualizer.destroy();
  });

  it("scrollToIndex adds the margin", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { scrollMargin: 200 });
    virtualizer.scrollToIndex(10);
    expect(element.scrollTop).toBe(700);
    virtualizer.destroy();
  });
});

describe("scrollPadding", () => {
  it("lands a row below sticky chrome", () => {
    const element = surface({ height: 200 });
    const virtualizer = make(element, { scrollPaddingStart: 40 });
    virtualizer.scrollToIndex(10);
    // Item 10 is at 500; the chrome covers the top 40, so it stops at 460.
    expect(element.scrollTop).toBe(460);
    virtualizer.destroy();
  });

  it("keeps an end-aligned row clear of the bottom chrome", () => {
    const element = surface({ height: 200 });
    const virtualizer = make(element, { scrollPaddingEnd: 30 });
    virtualizer.scrollToIndex(10, "end");
    // 500 + 50 - 200 + 30.
    expect(element.scrollTop).toBe(380);
    virtualizer.destroy();
  });

  it("does not move the window: a row under chrome is still visible", () => {
    // The window must be identical with and without chrome padding. A row under a
    // translucent toolbar is painted, and shrinking the window would unmount rows the user
    // can see — the padding is a scroll-target rule, not a clipping rule, which is the whole
    // reason it is a separate option from `overscan`.
    const plainRanges: Range[] = [];
    const padded = make(surface({ height: 200 }), { scrollPaddingStart: 40 }, plainRanges);
    padded.update();
    const paddedRange = plainRanges.at(-1);
    padded.destroy();

    const bareRanges: Range[] = [];
    const bare = make(surface({ height: 200 }), {}, bareRanges);
    bare.update();
    bare.destroy();

    expect(paddedRange).toEqual(bareRanges.at(-1));
    expect(paddedRange?.end).toBe(4);
  });
});

describe("offsetOf / indexAt", () => {
  it("answers a row's offset in O(log n) form and round-trips", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 100_000, itemSize: 20 });
    expect(virtualizer.offsetOf(50)).toBe(1000);
    expect(virtualizer.indexAt(1000)).toBe(50);
    // Halfway into row 50 is still row 50.
    expect(virtualizer.indexAt(1015)).toBe(50);
    expect(virtualizer.indexAt(0)).toBe(0);
    virtualizer.destroy();
  });

  it("reflects a measurement", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 10, itemSize: 20 });
    expect(virtualizer.offsetOf(1)).toBe(20);
    const row = document.createElement("div");
    row.dataset["index"] = "0";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 0, height: 70, top: 0, left: 0, right: 0, bottom: 70 }),
    });
    virtualizer.measureElement(row);
    expect(virtualizer.offsetOf(1)).toBe(70);
    virtualizer.destroy();
  });

  it("clamps an index past the end to the last row's offset", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 10, itemSize: 20 });
    expect(virtualizer.offsetOf(99)).toBe(180);
    virtualizer.destroy();
  });

  it("getTotalSize is the list length in pixels", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 40, itemSize: 25 });
    expect(virtualizer.getTotalSize()).toBe(1000);
    virtualizer.destroy();
  });
});

describe("lanes in the binding", () => {
  it("reports an item's row offset, not an item-indexed one", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 30, itemSize: 20, lanes: 3 });
    // Items 0, 1 and 2 share row 0; item 3 starts row 1 at 20.
    expect(virtualizer.offsetOf(0)).toBe(0);
    expect(virtualizer.offsetOf(2)).toBe(0);
    expect(virtualizer.offsetOf(3)).toBe(20);
    expect(virtualizer.offsetOf(6)).toBe(40);
    virtualizer.destroy();
  });

  it("indexAt answers the first item of the row at an offset", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 30, itemSize: 20, lanes: 3 });
    expect(virtualizer.indexAt(0)).toBe(0);
    expect(virtualizer.indexAt(20)).toBe(3);
    expect(virtualizer.indexAt(40)).toBe(6);
    virtualizer.destroy();
  });

  it("the window is reported in item indices and as tall as its rows", () => {
    const element = surface({ height: 100 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { count: 30, itemSize: 20, lanes: 3 }, ranges);
    virtualizer.update();
    // Ten rows of 20; a 100px viewport shows five, so the window is 15 items.
    expect(ranges.at(-1)).toEqual({ start: 0, end: 15, offset: 0, size: 100, total: 200 });
    virtualizer.destroy();
  });

  it("a measurement in one lane updates its whole row", () => {
    const element = surface({ height: 100 });
    const ranges: Range[] = [];
    const virtualizer = make(element, { count: 30, itemSize: 20, lanes: 3 }, ranges);
    virtualizer.update();
    const before = virtualizer.offsetOf(3);

    // The middle lane of row 0 grows to 60: the row is now 60 tall, so row 1 moves down.
    const row = document.createElement("div");
    row.dataset["index"] = "1";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 0, height: 60, top: 0, left: 0, right: 0, bottom: 60 }),
    });
    virtualizer.measureElement(row);

    expect(virtualizer.offsetOf(0)).toBe(0);
    // Every lane of row 0 is at its top edge, and row 1 moved by the row's growth.
    expect(virtualizer.offsetOf(2)).toBe(0);
    expect(virtualizer.offsetOf(3)).toBe(60);
    expect(virtualizer.offsetOf(3)).toBeGreaterThan(before);
    virtualizer.destroy();
  });

  it("a taller lane in a later row does not move an earlier one", () => {
    const element = surface({ height: 100 });
    const virtualizer = make(element, { count: 30, itemSize: 20, lanes: 3 });
    virtualizer.update();
    const row = document.createElement("div");
    row.dataset["index"] = "4";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 0, height: 50, top: 0, left: 0, right: 0, bottom: 50 }),
    });
    virtualizer.measureElement(row);
    expect(virtualizer.offsetOf(3)).toBe(20);
    expect(virtualizer.offsetOf(6)).toBe(70);
    virtualizer.destroy();
  });
});
