import { describe, expect, it } from "vite-plus/test";
import { createSizeIndex, gridCells, gridWindow } from "../src/live/index";
import type { GridWindowOptions } from "../src/live/index";

function grid(overrides: Partial<GridWindowOptions> = {}): GridWindowOptions {
  return {
    rowCount: 10_000,
    columnCount: 10_000,
    rowSize: 20,
    columnSize: 100,
    scrollTop: 0,
    scrollLeft: 0,
    viewportHeight: 200,
    viewportWidth: 300,
    ...overrides,
  };
}

describe("gridWindow", () => {
  it("windows both axes at the origin", () => {
    const window = gridWindow(grid({ overscan: 0 }));
    expect(window.rows.start).toBe(0);
    expect(window.rows.end).toBe(10);
    expect(window.rows.total).toBe(200_000);
    expect(window.columns.start).toBe(0);
    expect(window.columns.end).toBe(3);
    expect(window.columns.total).toBe(1_000_000);
  });

  it("moves each axis independently", () => {
    const window = gridWindow(grid({ scrollTop: 400, scrollLeft: 250, overscan: 0 }));
    expect(window.rows.start).toBe(20);
    expect(window.rows.offset).toBe(400);
    // 250 across 100px columns is the third one.
    expect(window.columns.start).toBe(2);
    expect(window.columns.offset).toBe(200);
  });

  it("is bounded by each axis on its own", () => {
    const window = gridWindow(grid({ scrollTop: 10_000_000, scrollLeft: 0, overscan: 0 }));
    // The row axis clamps to its end, and the column axis stays at the start.
    expect(window.rows.end).toBe(10_000);
    expect(window.columns.start).toBe(0);
  });

  it("takes per-axis estimates", () => {
    const window = gridWindow(
      grid({
        rowCount: 3,
        columnCount: 2,
        rowSize: (row) => 10 * (row + 1),
        columnSize: (column) => 50 + column,
        viewportHeight: 1000,
        viewportWidth: 1000,
        overscan: 0,
      }),
    );
    expect(window.rows.total).toBe(60);
    expect(window.columns.total).toBe(101);
  });

  it("a margin applies to the vertical axis only", () => {
    const plain = gridWindow(grid({ scrollTop: 100, overscan: 0 }));
    const margin = gridWindow(grid({ scrollTop: 100, overscan: 0, scrollMargin: 100 }));
    // With 100px of chrome above the grid, the same scrollTop is the grid's own top.
    expect(margin.rows.start).toBe(0);
    expect(plain.rows.start).toBe(5);
    expect(margin.columns.start).toBe(plain.columns.start);
  });

  it("uses an index for O(log n) geometry", () => {
    const rows = createSizeIndex({ count: 10_000, estimate: () => 20 });
    const columns = createSizeIndex({ count: 10_000, estimate: () => 100 });
    const window = gridWindow(
      grid({
        rowIndex: rows,
        columnIndex: columns,
        scrollTop: 1000,
        scrollLeft: 1000,
        overscan: 0,
      }),
    );
    expect(window.rows.start).toBe(50);
    expect(window.columns.start).toBe(10);
    expect(window.rows.offset).toBe(1000);
  });

  it("an index and a scan agree", () => {
    const rows = createSizeIndex({ count: 500, estimate: (row) => 20 + (row % 5) });
    const columns = createSizeIndex({ count: 500, estimate: (column) => 40 + (column % 3) * 7 });
    const scanned = gridWindow(
      grid({ rowCount: 500, columnCount: 500, rowSize: (row) => 20 + (row % 5), columnSize: (column) => 40 + (column % 3) * 7, scrollTop: 800, scrollLeft: 400 }),
    );
    const indexed = gridWindow(
      grid({ rowCount: 500, columnCount: 500, rowIndex: rows, columnIndex: columns, scrollTop: 800, scrollLeft: 400 }),
    );
    expect(indexed).toEqual(scanned);
  });

  it("handles an empty axis", () => {
    expect(gridWindow(grid({ rowCount: 0 })).rows).toEqual({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
    expect(gridWindow(grid({ columnCount: 0 })).columns).toEqual({ start: 0, end: 0, offset: 0, size: 0, total: 0 });
  });
});

describe("frozen edges", () => {
  it("reports a frozen row that is above the window", () => {
    const window = gridWindow(grid({ scrollTop: 400, overscan: 0, frozen: { rows: 1 } }));
    expect(window.rows.start).toBe(20);
    expect(window.frozenRows).toEqual([0]);
  });

  it("stops reporting a frozen row once the window owns it", () => {
    // The window starts at row 0, so row 0 is in it; painting it twice is the bug.
    const window = gridWindow(grid({ scrollTop: 0, overscan: 0, frozen: { rows: 2 } }));
    expect(window.frozenRows).toEqual([]);
  });

  it("reports only the frozen rows the window has passed", () => {
    // Ten rows of 20 in a 100px viewport, so the list can scroll 100px. Scrolled to 40, the
    // window starts at row 2: rows 0 and 1 are frozen and above it.
    const window = gridWindow(
      grid({ rowCount: 10, scrollTop: 40, rowSize: 20, viewportHeight: 100, overscan: 0, frozen: { rows: 3 } }),
    );
    expect(window.rows.start).toBe(2);
    expect(window.frozenRows).toEqual([0, 1]);
  });

  it("freezes columns independently", () => {
    const window = gridWindow(grid({ scrollLeft: 500, overscan: 0, frozen: { columns: 2 } }));
    expect(window.frozenColumns).toEqual([0, 1]);
    expect(window.frozenRows).toEqual([]);
  });

  it("clamps a freeze count to the axis", () => {
    // Three rows of 20 in a 20px viewport can scroll 40, which is row 2; freezing 99 rows
    // cannot report a row that does not exist.
    const window = gridWindow(
      grid({ rowCount: 3, scrollTop: 40, rowSize: 20, viewportHeight: 20, overscan: 0, frozen: { rows: 99 } }),
    );
    expect(window.frozenRows).toEqual([0, 1]);
  });

  it("freezes everything when asked for Infinity", () => {
    const window = gridWindow(
      grid({ rowCount: 3, rowSize: 20, scrollTop: 40, viewportHeight: 20, overscan: 0, frozen: { rows: Infinity } }),
    );
    expect(window.frozenRows).toEqual([0, 1]);
  });

  it("ignores a negative or broken freeze count", () => {
    for (const rows of [-1, Number.NaN]) {
      expect(gridWindow(grid({ frozen: { rows } })).frozenRows).toEqual([]);
    }
  });
});

describe("gridCells", () => {
  it("emits row-major cells with their offsets", () => {
    const window = gridWindow(
      grid({ rowCount: 2, columnCount: 2, rowSize: 10, columnSize: 20, viewportHeight: 100, viewportWidth: 100, overscan: 0 }),
    );
    const rows = createSizeIndex({ count: 2, estimate: () => 10 });
    const columns = createSizeIndex({ count: 2, estimate: () => 20 });
    expect([...gridCells(window, rows, columns)]).toEqual([
      { row: 0, column: 0, y: 0, x: 0, height: 10, width: 20 },
      { row: 0, column: 1, y: 0, x: 20, height: 10, width: 20 },
      { row: 1, column: 0, y: 10, x: 0, height: 10, width: 20 },
      { row: 1, column: 1, y: 10, x: 20, height: 10, width: 20 },
    ]);
  });

  it("is lazy: a host that stops early does not enumerate the rest", () => {
    const window = gridWindow(grid({ overscan: 0 }));
    const rows = createSizeIndex({ count: 10_000, estimate: () => 20 });
    const columns = createSizeIndex({ count: 10_000, estimate: () => 100 });
    const iterator = gridCells(window, rows, columns);
    const first = iterator.next();
    expect(first.done).toBe(false);
    expect(first.value).toEqual({ row: 0, column: 0, y: 0, x: 0, height: 20, width: 100 });
    // The rest is never materialised: no array of 30,000 cells exists anywhere.
    iterator.return?.(undefined);
  });

  it("reflects a measured size in the geometry", () => {
    const rows = createSizeIndex({ count: 3, estimate: () => 10 });
    rows.set(0, 50);
    const window = gridWindow(
      grid({ rowCount: 3, columnCount: 1, rowIndex: rows, columnSize: 20, viewportHeight: 1000, viewportWidth: 100, overscan: 0 }),
    );
    const cells = [...gridCells(window, rows, createSizeIndex({ count: 1, estimate: () => 20 }))];
    expect(cells.map((cell) => cell.y)).toEqual([0, 50, 60]);
  });
});

describe("grid options", () => {
  it("takes a measured reader on each axis", () => {
    const window = gridWindow(
      grid({
        rowCount: 3,
        columnCount: 2,
        rowSize: 10,
        columnSize: 50,
        measuredRow: (row) => (row === 0 ? 40 : undefined),
        measuredColumn: (column) => (column === 0 ? 90 : undefined),
        viewportHeight: 1000,
        viewportWidth: 1000,
        overscan: 0,
      }),
    );
    expect(window.rows.total).toBe(60);
    expect(window.columns.total).toBe(140);
  });

  it("accepts a range index as well as a size index", () => {
    // The two shapes differ by `total`: a method on SizeIndex, a number on RangeIndex. Both
    // are accepted, so a host that already holds a prefix sum does not have to adapt it.
    const prefixes = [0, 30, 70, 120];
    const rangeIndex = {
      count: 3,
      total: 120,
      offsetOf: (index: number) => prefixes[Math.min(Math.max(index, 0), 3)] ?? 0,
      indexAt: (offset: number) => {
        let index = 0;
        while (index < 2 && (prefixes[index + 1] ?? 0) <= offset) index += 1;
        return index;
      },
    };
    const window = gridWindow(
      grid({
        rowCount: 3,
        columnCount: 3,
        rowIndex: rangeIndex,
        columnIndex: rangeIndex,
        viewportHeight: 1000,
        viewportWidth: 1000,
        overscan: 0,
      }),
    );
    expect(window.rows.total).toBe(120);
    expect(window.rows.end).toBe(3);
  });

  it("a constant size works on both axes", () => {
    const window = gridWindow(
      grid({ rowCount: 4, columnCount: 4, rowSize: 25, columnSize: 40, viewportHeight: 1000, viewportWidth: 1000, overscan: 0 }),
    );
    expect([window.rows.total, window.columns.total]).toEqual([100, 160]);
  });
});
