import { describe, expect, it } from "vite-plus/test";
import {
  defaultRangeExtractor,
  keepMounted,
  normalizeIndices,
  withStickyIndices,
} from "../src/live/index";
import type { Range } from "../src/live/index";

const range = (start: number, end: number): Range => ({
  start,
  end,
  offset: start * 10,
  size: (end - start) * 10,
  total: 1000,
});

describe("defaultRangeExtractor", () => {
  it("is exactly the window", () => {
    expect(defaultRangeExtractor({ range: range(3, 6), count: 100 })).toEqual([3, 4, 5]);
  });

  it("is empty for an empty window", () => {
    expect(defaultRangeExtractor({ range: range(4, 4), count: 100 })).toEqual([]);
  });
});

describe("withStickyIndices", () => {
  it("adds a pinned row that the window has scrolled past", () => {
    const extract = withStickyIndices([0]);
    expect(extract({ range: range(20, 24), count: 100 })).toEqual([0, 20, 21, 22, 23]);
  });

  it("does not duplicate a pinned row the window already has", () => {
    const extract = withStickyIndices([0, 1]);
    // The union is de-duplicated, so row 1 is not rendered twice when the window reaches it.
    expect(extract({ range: range(0, 3), count: 100 })).toEqual([0, 1, 2]);
  });

  it("drops a pinned index past the data", () => {
    const extract = withStickyIndices([0, 500]);
    expect(extract({ range: range(2, 4), count: 10 })).toEqual([0, 2, 3]);
  });

  it("drops a negative or fractional pinned index", () => {
    const extract = withStickyIndices([-1, 1.5, 0]);
    expect(extract({ range: range(2, 3), count: 10 })).toEqual([0, 2]);
  });

  it("survives a count that shrank to zero", () => {
    const extract = withStickyIndices([0]);
    expect(extract({ range: range(0, 0), count: 0 })).toEqual([]);
  });

  it("keepMounted is the same policy under a clearer name", () => {
    expect(keepMounted).toBe(withStickyIndices);
  });
});

describe("normalizeIndices", () => {
  it("sorts, de-duplicates and drops out-of-range work from a host extractor", () => {
    expect(normalizeIndices([5, 1, 5, -2, 99, 3], 10)).toEqual([1, 3, 5]);
  });

  it("drops non-integers", () => {
    expect(normalizeIndices([1.2, 2, Number.NaN, Number.POSITIVE_INFINITY, 3], 10)).toEqual([2, 3]);
  });

  it("is empty when nothing survives", () => {
    expect(normalizeIndices([], 10)).toEqual([]);
    expect(normalizeIndices([7], 0)).toEqual([]);
  });

  it("clamps a fractional count", () => {
    expect(normalizeIndices([0, 1, 2, 3], 2.9)).toEqual([0, 1]);
  });
});
