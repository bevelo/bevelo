// Key anchors and alignment as pure maths, and the virtualizer's server render: no
// document exists in this environment.

import { describe, expect, it } from "vite-plus/test";
import { alignedOffset, anchoredStart, captureAnchor, createSizeIndex, trackOf } from "../src/pure/index";
import { createVirtualizer } from "../src/live/index";

const keyAt = (i: number): string => "k" + i;

describe("anchoredStart", () => {
  it("follows the end only in end mode when the view was at the end", () => {
    const index = createSizeIndex({ count: 30, estimate: () => 10 });
    const view = { start: 200, size: 100 };
    const anchor = captureAnchor(index, keyAt, { start: 55, size: 100 });
    const indexOf = (key: string): number => Number(key.slice(1)) + 5;
    expect(anchoredStart({ mode: "end", wasAtEnd: true, anchor, index, view, indexOf })).toBe(200);
    // Prepending five items moves k5 down by 50.
    expect(anchoredStart({ mode: "end", wasAtEnd: false, anchor, index, view, indexOf })).toBe(105);
    expect(anchoredStart({ mode: "start", wasAtEnd: true, anchor, index, view, indexOf })).toBe(105);
    expect(anchoredStart({ mode: "start", wasAtEnd: false, anchor: null, index, view, indexOf })).toBe(200);
  });
});

describe("alignedOffset", () => {
  it("clamps to the scrollable range", () => {
    const index = createSizeIndex({ count: 10, estimate: () => 20 });
    const view = { start: 0, size: 100 };
    const none = { start: 0, end: 0 };
    expect(alignedOffset(index, 9, "start", view, none)).toBe(100);
    expect(alignedOffset(index, 0, "end", view, none)).toBe(0);
    expect(alignedOffset(index, 5, "end", view, { start: 0, end: 30 })).toBe(50);
  });
});

describe("trackOf", () => {
  it("answers per slot over an index of rows", () => {
    const index = createSizeIndex({ count: 3, estimate: (row) => [10, 30, 20][row]! });
    const track = trackOf(index, keyAt, (key) => Number(key.slice(1)), 3, 7, 8);
    expect([track.count, track.lanes, track.total, track.version]).toEqual([8, 3, 60, 7]);
    expect([track.startOf(4), track.sizeOf(4), track.indexAt(45), track.indexAt(1000)]).toEqual([10, 30, 6, 6]);
    expect(() => track.keyAt(8)).toThrow(RangeError);
  });
});

describe("server render", () => {
  it("renders the head from initialRect, or the tail with an end anchor", () => {
    expect(typeof document).toBe("undefined");
    const options = { scroller: null, count: 1000, key: keyAt, estimate: 20, initialRect: { width: 300, height: 100 } };
    const head = createVirtualizer(options);
    expect(head.get().items.map((item) => item.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const tail = createVirtualizer({ ...options, anchor: "end" });
    expect(tail.get().range).toMatchObject({ start: 993, end: 1000, total: 20_000 });
    expect(tail.get().atEnd).toBe(true);
    head.dispose();
    tail.dispose();
  });
});
