import { describe, expect, it } from "vite-plus/test";
import { anchorFor, createSizeIndex, reconcileAnchor } from "../src/index";

function indexOf(count: number, size: number) {
  return createSizeIndex({ count, estimate: () => size });
}

describe("anchorFor", () => {
  it("captures the item and the point inside it", () => {
    expect(anchorFor({ index: 4, offsetWithinItem: 12 })).toEqual({
      index: 4,
      offsetWithinItem: 12,
    });
  });

  it("normalises a fractional or negative point", () => {
    expect(anchorFor({ index: 2.9, offsetWithinItem: 3.7 })).toEqual({
      index: 2,
      offsetWithinItem: 3.7,
    });
    expect(anchorFor({ index: -4, offsetWithinItem: -8 })).toEqual({
      index: 0,
      offsetWithinItem: 0,
    });
    expect(anchorFor({ index: Number.NaN, offsetWithinItem: Number.NaN })).toEqual({
      index: 0,
      offsetWithinItem: 0,
    });
  });
});

describe("reconcileAnchor", () => {
  it("keeps the viewport on the same item when an item above is measured taller", () => {
    const index = indexOf(20, 50);
    const anchor = anchorFor({ index: 10, offsetWithinItem: 0 });
    expect(index.offsetOf(10)).toBe(500);

    // Item 2 grows by 150px, so everything after it moves down by 150px.
    index.set(2, 200);
    expect(index.offsetOf(10)).toBe(650);
    expect(reconcileAnchor(anchor, index, 500)).toBe(650);
  });

  it("preserves the point inside the anchored item", () => {
    const index = indexOf(20, 50);
    const anchor = anchorFor({ index: 10, offsetWithinItem: 25 });
    index.set(0, 100);
    expect(reconcileAnchor(anchor, index, 500)).toBe(575);
  });

  it("keeps the visible items still when items are prepended", () => {
    const before = indexOf(20, 50);
    expect(before.offsetOf(10)).toBe(500);
    const anchor = anchorFor({ index: 10, offsetWithinItem: 0 });

    // Three 80px rows arrive above the anchor: the first loaded item is now the
    // old item 10 at logical index 13.
    const after = createSizeIndex({
      count: 23,
      estimate: (item) => (item < 3 ? 80 : 50),
    });
    expect(after.offsetOf(13)).toBe(740);
    // The anchor is index-based, not identity-based, so moving the item's index
    // is the caller's job: three rows arrived above it.
    const moved = anchorFor({ index: anchor.index + 3, offsetWithinItem: anchor.offsetWithinItem });
    expect(reconcileAnchor(moved, after, 500)).toBe(740);
  });

  it("is an identity when the layout did not change", () => {
    const index = indexOf(10, 40);
    const anchor = anchorFor({ index: 3, offsetWithinItem: 7 });
    expect(reconcileAnchor(anchor, index, 127)).toBe(127);
  });

  it("falls back to the browser's offset when there is no layout", () => {
    const empty = createSizeIndex({ count: 0, estimate: () => 10 });
    expect(reconcileAnchor(anchorFor({ index: 2, offsetWithinItem: 2 }), empty, 321)).toBe(321);
  });

  it("normalises the fallback offset", () => {
    const empty = createSizeIndex({ count: 0, estimate: () => 10 });
    expect(reconcileAnchor(anchorFor({ index: 0, offsetWithinItem: 0 }), empty, Number.NaN)).toBe(0);
    expect(reconcileAnchor(anchorFor({ index: 0, offsetWithinItem: 0 }), empty, -50)).toBe(0);
  });

  it("does not invent a position for an anchor whose item disappeared", () => {
    const shrunk = indexOf(3, 50);
    const anchor = anchorFor({ index: 9, offsetWithinItem: 0 });
    expect(reconcileAnchor(anchor, shrunk, 120)).toBe(120);
  });

  it("never returns a negative scroll", () => {
    const index = indexOf(5, 50);
    const anchor = { index: 0, offsetWithinItem: -30 };
    expect(reconcileAnchor(anchor, index, 0)).toBe(0);
  });

  it("round-trips through a measurement that does not move the anchor", () => {
    const index = indexOf(10, 50);
    const anchor = anchorFor({ index: 8, offsetWithinItem: 10 });
    // Measuring the anchored item's own height does not move its top edge.
    index.set(8, 90);
    expect(reconcileAnchor(anchor, index, 410)).toBe(410);
    expect(index.offsetOf(8)).toBe(400);
  });
});
