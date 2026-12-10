import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_OVERSCAN, computeRange } from "../src/live/index";
import type { RangeInput } from "../src/live/index";

function range(overrides: Partial<RangeInput> & Pick<RangeInput, "count" | "estimate">): RangeInput {
  const base: RangeInput = {
    count: overrides.count,
    estimate: overrides.estimate,
    scroll: overrides.scroll ?? 0,
    viewport: overrides.viewport ?? 0,
    ...(overrides.overscan === undefined ? {} : { overscan: overrides.overscan }),
    ...(overrides.measured === undefined ? {} : { measured: overrides.measured }),
    ...(overrides.lanes === undefined ? {} : { lanes: overrides.lanes }),
    ...(overrides.scrollMargin === undefined ? {} : { scrollMargin: overrides.scrollMargin }),
    ...(overrides.index === undefined ? {} : { index: overrides.index }),
  };
  return base;
}

describe("computeRange", () => {
  it("returns an empty window for an empty list", () => {
    const result = computeRange(range({ count: 0, estimate: () => 50, viewport: 400 }));
    expect(result).toEqual({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
  });

  it("normalises a negative or non-finite count to empty", () => {
    expect(computeRange(range({ count: -3, estimate: () => 10 })).end).toBe(0);
    expect(computeRange(range({ count: Number.NaN, estimate: () => 10 })).total).toBe(0);
  });

  it("renders a single item even when the viewport is taller than the list", () => {
    const result = computeRange(range({ count: 1, estimate: () => 50, viewport: 400 }));
    expect(result.start).toBe(0);
    expect(result.end).toBe(1);
    expect(result.offset).toBe(0);
    expect(result.size).toBe(50);
    expect(result.total).toBe(50);
  });

  it("windows a uniform list at scroll 0 without overscan", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 40, viewport: 100, overscan: 0 }),
    );
    expect(result.start).toBe(0);
    expect(result.end).toBe(3);
    expect(result.offset).toBe(0);
    expect(result.size).toBe(120);
    expect(result.total).toBe(400);
  });

  it("moves the window with the scroll offset", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 40, viewport: 100, overscan: 0, scroll: 100 }),
    );
    expect(result.start).toBe(2);
    expect(result.end).toBe(5);
    expect(result.offset).toBe(80);
    expect(result.size).toBe(120);
  });

  it("applies overscan on both sides", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 50, viewport: 100, overscan: 1, scroll: 200 }),
    );
    expect(result.start).toBe(3);
    expect(result.end).toBe(7);
    expect(result.offset).toBe(150);
    expect(result.size).toBe(200);
    expect(result.total).toBe(500);
  });

  it("defaults overscan to DEFAULT_OVERSCAN", () => {
    expect(DEFAULT_OVERSCAN).toBe(1);
    const result = computeRange(range({ count: 10, estimate: () => 50, viewport: 100 }));
    expect(result.start).toBe(0);
    expect(result.end).toBe(3);
  });

  it("clamps overscan to the list bounds", () => {
    const result = computeRange(
      range({ count: 2, estimate: () => 10, viewport: 100, overscan: 5 }),
    );
    expect(result.start).toBe(0);
    expect(result.end).toBe(2);
  });

  it("handles non-uniform estimates", () => {
    const sizes = [100, 20, 20, 20, 20];
    const result = computeRange(
      range({
        count: sizes.length,
        estimate: (index) => sizes[index] ?? 0,
        viewport: 60,
        overscan: 0,
        scroll: 50,
      }),
    );
    expect(result.start).toBe(0);
    expect(result.end).toBe(2);
    expect(result.offset).toBe(0);
    expect(result.size).toBe(120);
    expect(result.total).toBe(180);
  });

  it("prefers measured sizes over the estimate", () => {
    const result = computeRange(
      range({
        count: 3,
        estimate: () => 50,
        measured: (index) => (index === 1 ? 150 : undefined),
        viewport: 50,
        overscan: 0,
        scroll: 100,
      }),
    );
    expect(result.start).toBe(1);
    expect(result.end).toBe(2);
    expect(result.offset).toBe(50);
    expect(result.size).toBe(150);
    expect(result.total).toBe(250);
  });

  it("falls back to the estimate for invalid measurements", () => {
    const result = computeRange(
      range({
        count: 2,
        estimate: () => 30,
        measured: (index) => (index === 0 ? Number.NaN : -10),
        viewport: 30,
        overscan: 0,
      }),
    );
    expect(result.total).toBe(60);
    expect(result.end).toBe(1);
  });

  it("keeps the window inside the list when scrolled past the end", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 50, viewport: 100, overscan: 0, scroll: 10_000 }),
    );
    expect(result.start).toBe(8);
    expect(result.end).toBe(10);
    expect(result.offset).toBe(400);
    expect(result.size).toBe(100);
    expect(result.total).toBe(500);
  });

  it("clamps a negative scroll to the top", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 50, viewport: 100, overscan: 0, scroll: -40 }),
    );
    expect(result.start).toBe(0);
    expect(result.offset).toBe(0);
  });

  it("still renders one item when the viewport is 0", () => {
    const result = computeRange(
      range({ count: 5, estimate: () => 10, viewport: 0, overscan: 0, scroll: 15 }),
    );
    expect(result.start).toBe(1);
    expect(result.end).toBe(2);
    expect(result.offset).toBe(10);
    expect(result.size).toBe(10);
    expect(result.total).toBe(50);
  });

  it("copes with zero-height items", () => {
    const result = computeRange(
      range({
        count: 3,
        estimate: (index) => (index === 0 ? 0 : 10),
        viewport: 5,
        overscan: 0,
      }),
    );
    expect(result.start).toBe(1);
    expect(result.end).toBe(2);
    expect(result.total).toBe(20);
  });

  it("uses fractional sizes exactly", () => {
    const result = computeRange(
      range({ count: 4, estimate: () => 10.5, viewport: 15, overscan: 0, scroll: 12 }),
    );
    expect(result.start).toBe(1);
    expect(result.end).toBe(3);
    expect(result.offset).toBeCloseTo(10.5, 10);
    expect(result.size).toBeCloseTo(21, 10);
    expect(result.total).toBeCloseTo(42, 10);
  });

  it("keeps start/end inside [0, count] across a matrix of inputs", () => {
    for (const count of [0, 1, 2, 17]) {
      for (const scroll of [-10, 0, 37, 10_000]) {
        for (const viewport of [0, 50, 10_000]) {
          const result = computeRange(
            range({ count, estimate: () => 13, viewport, scroll, overscan: 2 }),
          );
          expect(result.start).toBeGreaterThanOrEqual(0);
          expect(result.end).toBeGreaterThanOrEqual(result.start);
          expect(result.end).toBeLessThanOrEqual(count);
          expect(result.start).toBeLessThanOrEqual(count);
        }
      }
    }
  });

  it("asks each accessor at most once per item", () => {
    let estimates = 0;
    let measurements = 0;
    const result = computeRange(
      range({
        count: 6,
        estimate: () => {
          estimates += 1;
          return 25;
        },
        measured: () => {
          measurements += 1;
          return undefined;
        },
        viewport: 25,
      }),
    );
    expect(estimates).toBe(6);
    expect(measurements).toBe(6);
    expect(result.total).toBe(150);
  });

  it("never produces NaN offsets from a broken estimate", () => {
    const result = computeRange(
      range({
        count: 4,
        estimate: () => Number.NaN,
        viewport: 100,
        overscan: 0,
      }),
    );
    expect(result.total).toBe(0);
    expect(result.offset).toBe(0);
    expect(result.size).toBe(0);
  });
});

describe("scrollMargin", () => {
  // A list with 200px of content before it: a page header, a toolbar. The scroller reports
  // `scrollTop` in content coordinates, so item 0 is at 200 — not 0. Reading the raw offset
  // is what makes a list inside a document scroll one screenful early.
  it("subtracts the content before the list", () => {
    const result = computeRange(
      range({ count: 100, estimate: () => 50, viewport: 100, overscan: 0, scroll: 200, scrollMargin: 200 }),
    );
    expect(result.start).toBe(0);
    expect(result.offset).toBe(0);
    // total describes the list, never the margin: the host's spacer is already that tall.
    expect(result.total).toBe(5000);
  });

  it("windows from the list's own top", () => {
    const result = computeRange(
      range({ count: 100, estimate: () => 50, viewport: 100, overscan: 0, scroll: 450, scrollMargin: 200 }),
    );
    // 250px into the list is item 5.
    expect(result.start).toBe(5);
    expect(result.offset).toBe(250);
  });

  it("renders nothing while the viewport is still above the list", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 50, viewport: 100, overscan: 0, scroll: 40, scrollMargin: 200 }),
    );
    expect(result).toMatchObject({ start: 0, end: 0, offset: 0, size: 0, total: 500 });
  });

  it("renders nothing while the viewport is still above the list on the index path", () => {
    const estimate = () => 50;
    const result = computeRange(
      range({
        count: 10,
        estimate,
        viewport: 100,
        overscan: 0,
        scroll: 40,
        scrollMargin: 200,
        index: {
          count: 10,
          total: 500,
          offsetOf: (index) => index * 50,
          indexAt: (offset) => Math.min(9, Math.max(0, Math.floor(offset / 50))),
        },
      }),
    );
    expect(result).toMatchObject({ start: 0, end: 0, size: 0, total: 500 });
  });

  it("clamps the far edge to the list's own end", () => {
    const result = computeRange(
      range({ count: 10, estimate: () => 50, viewport: 100, overscan: 0, scroll: 9000, scrollMargin: 200 }),
    );
    expect(result.start).toBe(8);
    expect(result.end).toBe(10);
    expect(result.offset).toBe(400);
  });

  it("a zero, negative or broken margin changes nothing", () => {
    const plain = computeRange(range({ count: 20, estimate: () => 30, viewport: 90, overscan: 0, scroll: 120 }));
    for (const scrollMargin of [0, -200, Number.NaN]) {
      expect(
        computeRange(range({ count: 20, estimate: () => 30, viewport: 90, overscan: 0, scroll: 120, scrollMargin })),
      ).toEqual(plain);
    }
  });

  it("agrees between the scan and the index path", () => {
    const sizes = Array.from({ length: 40 }, (_, index) => 20 + (index % 7) * 5);
    const estimate = (index: number) => sizes[index] ?? 0;
    // The scan path.
    const scanned = computeRange(
      range({ count: 40, estimate, viewport: 120, overscan: 1, scroll: 380, scrollMargin: 90 }),
    );
    // The index path: a hand-built prefix sum over the same sizes.
    const prefixes = [0];
    for (const size of sizes) prefixes.push((prefixes.at(-1) ?? 0) + size);
    const indexed = computeRange(
      range({
        count: 40,
        estimate,
        viewport: 120,
        overscan: 1,
        scroll: 380,
        scrollMargin: 90,
        index: {
          count: 40,
          get total() {
            return prefixes.at(-1) ?? 0;
          },
          offsetOf: (index: number) => prefixes[Math.min(Math.max(index, 0), 40)] ?? 0,
          indexAt: (offset: number) => {
            let index = 0;
            while (index < 39 && (prefixes[index + 1] ?? 0) <= offset) index += 1;
            return index;
          },
        },
      }),
    );
    expect(indexed).toEqual(scanned);
  });
});
