import { describe, expect, it } from "vite-plus/test";
import { createSheetSizeIndex, gridCells, gridWindow, toRangeIndex } from "../src/live/index";

describe("createSheetSizeIndex", () => {
  it("supports variable initial sizes, set/reset, and gridWindow/gridCells integration", () => {
    const rows = createSheetSizeIndex({
      count: 100,
      defaultSize: 24,
      sizes: (i) => (i === 0 ? 40 : undefined),
    });
    const cols = createSheetSizeIndex({ count: 50, defaultSize: 100 });

    expect(rows.count).toBe(100);
    expect(rows.hasMeasured(0)).toBe(true);
    expect(rows.hasMeasured(1)).toBe(false);
    expect(rows.offsetOf(1)).toBe(40);
    expect(rows.offsetOf(2)).toBe(64);
    expect(rows.indexAt(50)).toBe(1);
    expect(toRangeIndex(rows).total).toBe(40 + 99 * 24);

    rows.set(5, 60);
    expect(rows.sizeOf(5)).toBe(60);
    expect(rows.offsetOf(6)).toBe(40 + 4 * 24 + 60);
    rows.reset(5);
    expect(rows.hasMeasured(5)).toBe(false);
    expect(rows.sizeOf(5)).toBe(24);

    const win = gridWindow({
      rowCount: rows.count,
      columnCount: cols.count,
      rowSize: 24,
      columnSize: 100,
      rowIndex: rows,
      columnIndex: cols,
      scrollTop: 50,
      scrollLeft: 120,
      viewportHeight: 120,
      viewportWidth: 250,
      overscan: 0,
    });
    const cells = [...gridCells(win, rows, cols)];
    expect(cells.length).toBeGreaterThan(0);
    expect(cells[0]?.row).toBe(win.rows.start);
  });

  it("handles insert, remove, and move while preserving measured heights", () => {
    const index = createSheetSizeIndex({ count: 5, defaultSize: 20 });
    index.set(1, 50);
    index.set(3, 80);
    // Sizes: [20, 50*, 20, 80*, 20] -> total 190
    expect(index.total()).toBe(190);

    // Insert 2 rows at index 1 (one custom size 35, one default)
    index.insert(1, 2, [35]);
    // Sizes: [20, 35*, 20, 50*, 20, 80*, 20] -> count 7, total 245
    expect(index.count).toBe(7);
    expect(index.total()).toBe(245);
    expect(index.sizeOf(1)).toBe(35);
    expect(index.hasMeasured(1)).toBe(true);
    expect(index.hasMeasured(2)).toBe(false);
    expect(index.sizeOf(3)).toBe(50);
    expect(index.sizeOf(5)).toBe(80);
    expect(index.offsetOf(5)).toBe(20 + 35 + 20 + 50 + 20);

    // Move [3, 4] (50*, 20) to index 1
    index.move(3, 1, 2);
    // Sizes: [20, 50*, 20, 35*, 20, 80*, 20]
    expect(index.sizeOf(1)).toBe(50);
    expect(index.sizeOf(3)).toBe(35);
    expect(index.total()).toBe(245);

    // Remove [2, 3] (20, 35*)
    index.remove(2, 2);
    // Sizes: [20, 50*, 20, 80*, 20] -> back to 5, total 190
    expect(index.count).toBe(5);
    expect(index.total()).toBe(190);
    expect(index.sizeOf(1)).toBe(50);
    expect(index.sizeOf(3)).toBe(80);
  });

  it("scales dynamically across 20,000 rows without drift", () => {
    const index = createSheetSizeIndex({ count: 20_000, defaultSize: 26 });
    index.set(15_000, 100);
    index.insert(0, 10);
    expect(index.count).toBe(20_010);
    expect(index.sizeOf(15_010)).toBe(100);
    expect(index.offsetOf(15_011)).toBe(15_010 * 26 + 100);
    expect(index.indexAt(15_010 * 26 + 50)).toBe(15_010);
  });
});
