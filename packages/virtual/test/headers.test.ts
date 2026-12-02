import { describe, expect, it } from "vite-plus/test";
import {
  columnWindow,
  columnWindowFromIndex,
  groupedHeaders,
  headerBand,
  stickyColumnOffsets,
  stickyTrailingColumnOffsets,
} from "../src/pure/headers";
import { createSizeIndex } from "../src/pure/measure";
import type { HeaderRow } from "../src/pure/headers";

/** `[y, height]` pairs for the reported rows, easier to assert than whole objects. */
function geometry(rows: readonly HeaderRow[]): Array<[number, number]> {
  return rows.map((row) => [row.y, row.height]);
}

describe("headerBand", () => {
  it("returns the whole band at scroll 0 in body coordinates", () => {
    const band = headerBand({ heights: [30, 44], scrollY: 0, viewportHeight: 100 });
    expect(band.offset).toBe(0);
    expect(band.rows).toEqual([
      { index: 0, y: 0, height: 30 },
      { index: 1, y: 30, height: 44 },
    ]);
  });

  it("releases rows that are fully past and pins the next one whole", () => {
    const band = headerBand({ heights: [30, 30, 30], scrollY: 45, viewportHeight: 60 });
    // Row 0 ends at 30, so it has scrolled past; row 1 starts at 30 and is cut
    // by the top edge but is still reported whole because the band pins rows.
    expect(band.offset).toBe(30);
    expect(band.rows.map((row) => row.index)).toEqual([1, 2]);
    expect(geometry(band.rows)).toEqual([
      [30, 30],
      [60, 30],
    ]);
  });

  it("keeps a partly visible first row rather than snapping it away", () => {
    const band = headerBand({ heights: [30, 30, 30], scrollY: 15, viewportHeight: 40 });
    expect(band.offset).toBe(0);
    expect(band.rows.map((row) => row.index)).toEqual([0, 1]);
    // Row 1 starts at 30, before the window ends at 55.
    expect(geometry(band.rows)).toEqual([
      [0, 30],
      [30, 30],
    ]);
  });

  it("returns an empty slice once the body has scrolled past the band", () => {
    expect(headerBand({ heights: [30, 40], scrollY: 70, viewportHeight: 120 })).toEqual({
      rows: [],
      offset: 70,
    });
    expect(headerBand({ heights: [30, 40], scrollY: 10_000, viewportHeight: 120 })).toEqual({
      rows: [],
      offset: 70,
    });
  });

  it("is empty for an empty height list", () => {
    expect(headerBand({ heights: [], scrollY: 300, viewportHeight: 100 })).toEqual({
      rows: [],
      offset: 0,
    });
  });

  it("reports a header taller than the viewport as one whole row", () => {
    const band = headerBand({ heights: [200], scrollY: 150, viewportHeight: 60 });
    expect(band.rows).toEqual([{ index: 0, y: 0, height: 200 }]);
    expect(band.offset).toBe(0);
    // Once the tall row's bottom passes the scroll offset, nothing is pinned.
    expect(headerBand({ heights: [200], scrollY: 250, viewportHeight: 60 })).toEqual({
      rows: [],
      offset: 200,
    });
  });

  it("returns no rows for a zero-height viewport", () => {
    expect(headerBand({ heights: [30, 30], scrollY: 0, viewportHeight: 0 })).toEqual({
      rows: [],
      offset: 0,
    });
    expect(headerBand({ heights: [30, 30], scrollY: 45, viewportHeight: 0 })).toEqual({
      rows: [],
      offset: 30,
    });
  });

  it("treats a negative scroll as the top and sanitises broken heights", () => {
    const top = headerBand({ heights: [24, 24], scrollY: -80, viewportHeight: 100 });
    expect(top.offset).toBe(0);
    expect(top.rows.map((row) => row.index)).toEqual([0, 1]);

    const broken = headerBand({
      heights: [Number.NaN, 28, -12, Number.POSITIVE_INFINITY],
      scrollY: 0,
      viewportHeight: 100,
    });
    expect(broken.rows).toEqual([
      { index: 1, y: 0, height: 28 },
      { index: 2, y: 28, height: 0 },
      { index: 3, y: 28, height: 0 },
    ]);
    expect(broken.offset).toBe(0);
    expect(broken.rows.every((row) => Number.isFinite(row.y) && Number.isFinite(row.height))).toBe(
      true,
    );
  });

  it("is empty when every height collapses to zero", () => {
    expect(headerBand({ heights: [0, 0, 0], scrollY: 0, viewportHeight: 100 })).toEqual({
      rows: [],
      offset: 0,
    });
  });

  it("uses fractional heights exactly", () => {
    const band = headerBand({ heights: [12.5, 12.5], scrollY: 10, viewportHeight: 10 });
    expect(band.offset).toBe(0);
    expect(geometry(band.rows)).toEqual([
      [0, 12.5],
      [12.5, 12.5],
    ]);
    expect(band.rows).toHaveLength(2);
  });

  it("touches every height exactly once", () => {
    const heights = [10, 20, 30, 40, 50];
    let reads = 0;
    const counted = heights.map((height) => {
      reads += 1;
      return height;
    });
    headerBand({ heights: counted, scrollY: 20, viewportHeight: 40 });
    expect(reads).toBe(heights.length);
  });
});

describe("groupedHeaders", () => {
  it("resolves start indices from spans", () => {
    expect(
      groupedHeaders([
        { id: "sales", span: 2, label: "Sales" },
        { id: "costs", span: 1 },
        { id: "delta", span: 3, label: "Delta" },
      ]),
    ).toEqual([
      { id: "sales", start: 0, span: 2 },
      { id: "costs", start: 2, span: 1 },
      { id: "delta", start: 3, span: 3 },
    ]);
  });

  it("accepts a single group", () => {
    expect(groupedHeaders([{ id: "all", span: 4, label: "Everything" }])).toEqual([
      { id: "all", start: 0, span: 4 },
    ]);
  });

  it("returns an empty list for no groups", () => {
    expect(groupedHeaders([])).toEqual([]);
    expect(groupedHeaders([], 0)).toEqual([]);
  });

  it("rejects a span total that disagrees with the column count", () => {
    const groups = [
      { id: "a", span: 2 },
      { id: "b", span: 1 },
    ];
    expect(() => groupedHeaders(groups, 3)).not.toThrow();
    expect(() => groupedHeaders(groups, 4)).toThrow(RangeError);
    expect(() => groupedHeaders(groups, 4)).toThrow(/span 3 columns but the grid has 4/);
  });

  it("rejects a zero or negative span instead of silently misaligning", () => {
    expect(() => groupedHeaders([{ id: "empty", span: 0 }])).toThrow(RangeError);
    expect(() => groupedHeaders([{ id: "negative", span: -2 }])).toThrow(RangeError);
  });

  it("rejects fractional and non-finite spans", () => {
    expect(() => groupedHeaders([{ id: "half", span: 1.5 }])).toThrow(RangeError);
    expect(() => groupedHeaders([{ id: "nan", span: Number.NaN }])).toThrow(RangeError);
    expect(() => groupedHeaders([{ id: "inf", span: Number.POSITIVE_INFINITY }])).toThrow(
      RangeError,
    );
  });

  it("rejects an invalid column count", () => {
    expect(() => groupedHeaders([], -1)).toThrow(RangeError);
    expect(() => groupedHeaders([], 2.5)).toThrow(RangeError);
  });
});

describe("columnWindow", () => {
  it("windows the columns at the start", () => {
    expect(
      columnWindow({ widths: [100, 100, 100], scrollX: 0, viewportWidth: 150, overscan: 0 }),
    ).toEqual({ start: 0, end: 2, offset: 0, total: 300 });
  });

  it("moves the window with the scroll offset", () => {
    const widths = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100];
    expect(columnWindow({ widths, scrollX: 350, viewportWidth: 200, overscan: 0 })).toEqual({
      start: 3,
      end: 6,
      offset: 300,
      total: 1000,
    });
  });

  it("clamps a scroll past the end to the last columns", () => {
    const widths = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100];
    expect(columnWindow({ widths, scrollX: 10_000, viewportWidth: 200, overscan: 0 })).toEqual({
      start: 8,
      end: 10,
      offset: 800,
      total: 1000,
    });
  });

  it("applies the default overscan on both sides", () => {
    const widths = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100];
    const window = columnWindow({ widths, scrollX: 300, viewportWidth: 100 });
    expect(window.start).toBe(2);
    expect(window.end).toBe(5);
    expect(window.offset).toBe(200);
    expect(window.total).toBe(1000);
  });

  it("clamps overscan to the column bounds", () => {
    const window = columnWindow({
      widths: [40, 40],
      scrollX: 100,
      viewportWidth: 50,
      overscan: 5,
    });
    expect(window.start).toBe(0);
    expect(window.end).toBe(2);
    expect(window.offset).toBe(0);
  });

  it("is empty for no columns", () => {
    expect(columnWindow({ widths: [], scrollX: 0, viewportWidth: 500 })).toEqual({
      start: 0,
      end: 0,
      offset: 0,
      total: 0,
    });
  });

  it("shows every column when the widths sum under the viewport", () => {
    expect(
      columnWindow({ widths: [10, 20, 40], scrollX: 60, viewportWidth: 500, overscan: 0 }),
    ).toEqual({ start: 0, end: 3, offset: 0, total: 70 });
  });

  it("clamps a negative scroll to the first column", () => {
    const window = columnWindow({
      widths: [100, 100, 100],
      scrollX: -50,
      viewportWidth: 100,
      overscan: 0,
    });
    expect(window.start).toBe(0);
    expect(window.offset).toBe(0);
  });

  it("sanitises broken widths so the prefix sums stay finite", () => {
    const window = columnWindow({
      widths: [Number.NaN, 50, -10, 25],
      scrollX: 0,
      viewportWidth: 60,
      overscan: 0,
    });
    expect(window.total).toBe(75);
    expect(window.start).toBe(1);
    expect(window.offset).toBe(0);
    expect(Number.isFinite(window.total)).toBe(true);
  });

  it("agrees with a brute-force scan on 10,000 columns (prefix sums, no per-column scan)", () => {
    const widths: number[] = [];
    for (let index = 0; index < 10_000; index += 1) widths.push((index % 13) + 1);
    const prefixes = [0];
    let total = 0;
    for (const width of widths) {
      total += width;
      prefixes.push(total);
    }

    function brute(scrollX: number, viewportWidth: number, overscan: number) {
      const maxScroll = Math.max(0, total - viewportWidth);
      const scroll = Math.min(Math.max(0, scrollX), maxScroll);
      let first = 0;
      while (first < widths.length && (prefixes[first + 1] ?? 0) <= scroll) first += 1;
      if (first >= widths.length) first = widths.length - 1;
      let end = 0;
      while (end < widths.length && (prefixes[end] ?? 0) < scroll + viewportWidth) end += 1;
      if (end <= first) end = first + 1;
      const start = Math.max(0, first - overscan);
      end = Math.min(widths.length, end + overscan);
      return { start, end, offset: prefixes[start] ?? 0, total };
    }

    for (const scrollX of [0, 30_000, 69_985, 1_000_000]) {
      for (const overscan of [0, 2]) {
        const window = columnWindow({ widths, scrollX, viewportWidth: 1_000, overscan });
        expect(window).toEqual(brute(scrollX, 1_000, overscan));
      }
    }
  });
});

describe("stickyColumnOffsets", () => {
  it("returns nothing when no column is frozen", () => {
    expect(stickyColumnOffsets([100, 60], 0)).toEqual([]);
  });

  it("computes prefix offsets for the frozen leading columns", () => {
    expect(stickyColumnOffsets([100, 60, 80], 2)).toEqual([
      { index: 0, offset: 0, width: 100 },
      { index: 1, offset: 100, width: 60 },
    ]);
  });

  it("clamps a frozen count larger than the column list", () => {
    expect(stickyColumnOffsets([40, 60], 9)).toEqual([
      { index: 0, offset: 0, width: 40 },
      { index: 1, offset: 40, width: 60 },
    ]);
  });

  it("returns nothing for an empty column list", () => {
    expect(stickyColumnOffsets([], 3)).toEqual([]);
  });

  it("normalises a negative, fractional or non-finite frozen count", () => {
    expect(stickyColumnOffsets([40, 60], -1)).toEqual([]);
    expect(stickyColumnOffsets([40, 60], Number.NaN)).toEqual([]);
    expect(stickyColumnOffsets([40, 60], 1.9)).toEqual([{ index: 0, offset: 0, width: 40 }]);
    expect(stickyColumnOffsets([40, 60], Number.POSITIVE_INFINITY)).toEqual([
      { index: 0, offset: 0, width: 40 },
      { index: 1, offset: 40, width: 60 },
    ]);
  });

  it("sanitises broken widths before summing them", () => {
    expect(stickyColumnOffsets([Number.NaN, 25, -8], 3)).toEqual([
      { index: 0, offset: 0, width: 0 },
      { index: 1, offset: 0, width: 25 },
      { index: 2, offset: 25, width: 0 },
    ]);
  });
});

describe("columnWindowFromIndex", () => {
  it("windows over a live index instead of an array", () => {
    const columns = createSizeIndex({ count: 10_000, estimate: () => 100 });
    const window = columnWindowFromIndex(columns, { scrollX: 550, viewportWidth: 200, overscan: 0 });
    expect(window).toEqual({ start: 5, end: 8, offset: 500, total: 1_000_000 });
  });

  it("reflects a measured width", () => {
    const columns = createSizeIndex({ count: 10, estimate: () => 100 });
    columns.set(0, 300);
    const window = columnWindowFromIndex(columns, { scrollX: 0, viewportWidth: 300, overscan: 0 });
    // The first column alone fills the viewport.
    expect(window.start).toBe(0);
    expect(window.end).toBe(1);
    expect(window.total).toBe(1200);
  });

  it("is empty for an empty index", () => {
    const columns = createSizeIndex({ count: 0, estimate: () => 100 });
    expect(columnWindowFromIndex(columns, { scrollX: 0, viewportWidth: 100 })).toEqual({
      start: 0,
      end: 0,
      offset: 0,
      total: 0,
    });
  });

  it("agrees with the array-shaped window", () => {
    const widths = [120, 80, 200, 60, 140];
    const columns = createSizeIndex({ count: widths.length, estimate: (index) => widths[index] ?? 0 });
    for (const scrollX of [0, 90, 300, 10_000]) {
      expect(columnWindowFromIndex(columns, { scrollX, viewportWidth: 250, overscan: 1 })).toEqual(
        columnWindow({ widths, scrollX, viewportWidth: 250, overscan: 1 }),
      );
    }
  });
});

describe("stickyColumnOffsets with SizeIndex and trailing sticky columns", () => {
  it("reads leading frozen columns from a SizeIndex", () => {
    const columns = createSizeIndex({ count: 1000, estimate: () => 50 });
    columns.set(0, 120);
    expect(stickyColumnOffsets(columns, 2)).toEqual([
      { index: 0, offset: 0, width: 120 },
      { index: 1, offset: 120, width: 50 },
    ]);
  });

  it("computes right-edge offsets for trailing frozen columns from arrays and SizeIndex", () => {
    expect(stickyTrailingColumnOffsets([100, 60, 80, 40], 2)).toEqual([
      { index: 2, offset: 40, width: 80 },
      { index: 3, offset: 0, width: 40 },
    ]);

    const columns = createSizeIndex({ count: 5, estimate: () => 50 });
    columns.set(4, 90);
    expect(stickyTrailingColumnOffsets(columns, 2)).toEqual([
      { index: 3, offset: 90, width: 50 },
      { index: 4, offset: 0, width: 90 },
    ]);
    expect(stickyTrailingColumnOffsets(columns, 0)).toEqual([]);
  });
});
