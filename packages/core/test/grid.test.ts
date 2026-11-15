import { describe, expect, it } from "vite-plus/test";
import * as core from "../src";
import { createGridFocus } from "../src/engines/grid";
import type { GridFocusOptions } from "../src/engines/grid";

/** A grid whose shape the test can change between reads. */
interface Shape {
  rows: number;
  columns: number;
}

type Options = Omit<GridFocusOptions, "rows" | "columns">;

function grid(rows: number, columns: number, options: Options = {}) {
  return createGridFocus({ rows: () => rows, columns: () => columns, ...options });
}

function resizeable(shape: Shape, options: Options = {}) {
  const engine = createGridFocus({
    rows: () => shape.rows,
    columns: () => shape.columns,
    ...options,
  });
  return { engine, shape };
}

describe("grid tab stop", () => {
  it("starts on the first enabled cell and reports the flat index", () => {
    const engine = grid(3, 3);
    expect(engine.index()).toBe(0);
    expect(engine.active()).toEqual({ row: 0, column: 0 });
  });

  it("skips cells the host has disabled when it resolves the first stop", () => {
    const engine = grid(3, 3, { isDisabled: (row, column) => row === 0 && column < 2 });
    expect(engine.index()).toBe(2);
    expect(engine.active()).toEqual({ row: 0, column: 2 });
  });

  it("reports no tab stop for an empty grid", () => {
    for (const engine of [grid(0, 4), grid(4, 0)]) {
      expect(engine.index()).toBe(-1);
      expect(engine.active()).toBeUndefined();
      expect(engine.move("ArrowRight")).toBeUndefined();
      expect(engine.focus(0, 0)).toBeUndefined();
      engine.setActive(0);
      expect(engine.index()).toBe(-1);
    }
  });

  it("reports no tab stop when every cell is disabled, but still owns the keys", () => {
    const engine = grid(2, 2, { isDisabled: () => true });
    expect(engine.index()).toBe(-1);
    expect(engine.active()).toBeUndefined();
    expect(engine.move("ArrowDown")).toBeUndefined();
    expect(engine.move("Home")).toBeUndefined();
    expect(engine.move("PageDown")).toBeUndefined();
    expect(engine.move("End", { ctrl: true })).toBeUndefined();
    expect(engine.focus(1, 1)).toBeUndefined();
    engine.setActive(0);
    expect(engine.index()).toBe(-1);
    // The arrows are the engine's: the caller still gets to preventDefault,
    // because a page must not scroll under a grid that merely has no free cell.
    expect(engine.key("ArrowRight")).toBe(true);
    expect(engine.index()).toBe(-1);
  });

  it("counts the index as row * columns + column", () => {
    const engine = grid(4, 5);
    expect(engine.focus(2, 3)).toEqual({ row: 2, column: 3 });
    expect(engine.index()).toBe(13);
    engine.setActive(19);
    expect(engine.active()).toEqual({ row: 3, column: 4 });
  });

  it("reads the shape as whole cells, and treats a non-finite count as none", () => {
    expect(grid(2.9, 2).index()).toBe(0);
    expect(grid(2, 3.7).focus(1, 3)).toEqual({ row: 1, column: 2 });
    expect(grid(Number.NaN, 3).index()).toBe(-1);
    expect(grid(-2, 3).index()).toBe(-1);
    expect(grid(2, Number.POSITIVE_INFINITY).index()).toBe(-1);
  });

  it("hands out a copy of the active cell", () => {
    const engine = grid(3, 3);
    engine.focus(1, 1);
    const cell = engine.active();
    if (cell !== undefined) {
      (cell as { row: number }).row = 2;
    }
    expect(engine.index()).toBe(4);
  });
});

describe("arrow movement", () => {
  it("moves along the row with Left/Right and clamps at the row's ends", () => {
    const engine = grid(2, 3);
    expect(engine.move("ArrowLeft")).toBeUndefined();
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 1 });
    expect(engine.index()).toBe(1);
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 2 });
    // The row is over; the arrow does not roll onto the next row.
    expect(engine.move("ArrowRight")).toBeUndefined();
    expect(engine.index()).toBe(2);
  });

  it("moves along the column with Up/Down and clamps at the column's ends", () => {
    const engine = grid(3, 2);
    expect(engine.move("ArrowUp")).toBeUndefined();
    expect(engine.move("ArrowDown")).toEqual({ row: 1, column: 0 });
    expect(engine.move("ArrowDown")).toEqual({ row: 2, column: 0 });
    expect(engine.move("ArrowDown")).toBeUndefined();
    expect(engine.index()).toBe(4);
  });

  it("wraps within the row when wrap is on, and stays in that row", () => {
    const engine = grid(3, 3, { wrap: true });
    expect(engine.move("ArrowLeft")).toEqual({ row: 0, column: 2 });
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 0 });
    engine.focus(2, 0);
    expect(engine.move("ArrowLeft")).toEqual({ row: 2, column: 2 });
  });

  it("wraps within the column when wrap is on, and stays in that column", () => {
    const engine = grid(3, 3, { wrap: true });
    engine.focus(0, 1);
    expect(engine.move("ArrowUp")).toEqual({ row: 2, column: 1 });
    expect(engine.move("ArrowDown")).toEqual({ row: 0, column: 1 });
  });

  it("skips disabled cells in the direction of travel", () => {
    const blocked = new Set(["0,1", "0,2", "1,0", "2,0"]);
    const engine = grid(3, 4, { isDisabled: (row, column) => blocked.has(row + "," + column) });
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 3 });
    engine.focus(0, 3);
    expect(engine.move("ArrowLeft")).toEqual({ row: 0, column: 0 });
    engine.focus(0, 3);
    expect(engine.move("ArrowDown")).toEqual({ row: 1, column: 3 });
    engine.focus(1, 3);
    engine.focus(0, 3);
    expect(engine.move("ArrowUp")).toBeUndefined();
    // The cells below the top of that column are blocked too, so the engine
    // stops rather than detouring sideways.
    engine.setActive(0);
    expect(engine.move("ArrowDown")).toBeUndefined();
  });

  it("skips a blocked row on the way down a column", () => {
    const engine = grid(3, 1, { isDisabled: (row) => row === 1 });
    expect(engine.move("ArrowDown")).toEqual({ row: 2, column: 0 });
  });

  it("wraps around disabled cells to the far end", () => {
    const engine = grid(1, 4, {
      wrap: true,
      isDisabled: (row, column) => row === 0 && (column === 1 || column === 2),
    });
    expect(engine.move("ArrowLeft")).toEqual({ row: 0, column: 3 });
  });

  it("does not move when every cell ahead is disabled", () => {
    const engine = grid(2, 2, { isDisabled: (row, column) => row === 0 && column === 1 });
    expect(engine.move("ArrowRight")).toBeUndefined();
    expect(engine.index()).toBe(0);
    expect(engine.move("ArrowDown")).toEqual({ row: 1, column: 0 });
  });

  it("has no move when wrap is on and only the current cell is enabled", () => {
    const engine = grid(2, 2, { wrap: true, isDisabled: (row, column) => row !== 0 || column !== 0 });
    expect(engine.move("ArrowRight")).toBeUndefined();
    expect(engine.move("ArrowLeft")).toBeUndefined();
    expect(engine.move("ArrowDown")).toBeUndefined();
    expect(engine.index()).toBe(0);
  });

  it("ignores keys it does not own", () => {
    const engine = grid(3, 3);
    for (const key of ["Enter", "Tab", "a", "Escape", " "]) {
      expect(engine.move(key)).toBeUndefined();
      expect(engine.key(key)).toBe(false);
    }
    expect(engine.index()).toBe(0);
  });
});

describe("Home, End and pages", () => {
  it("sends Home and End to the row's ends", () => {
    const engine = grid(3, 4);
    engine.focus(1, 2);
    expect(engine.move("Home")).toEqual({ row: 1, column: 0 });
    expect(engine.move("End")).toEqual({ row: 1, column: 3 });
    expect(engine.index()).toBe(7);
  });

  it("passes over disabled cells on the way to a row's end", () => {
    const engine = grid(3, 4, { isDisabled: (row, column) => row === 2 && (column === 0 || column === 3) });
    engine.focus(2, 2);
    expect(engine.move("Home")).toEqual({ row: 2, column: 1 });
    expect(engine.move("End")).toEqual({ row: 2, column: 2 });
  });

  it("does not move Home when the current cell is all the row has", () => {
    const engine = grid(2, 3, { isDisabled: (row, column) => row === 1 && column !== 1 });
    engine.focus(1, 1);
    expect(engine.move("Home")).toBeUndefined();
    expect(engine.move("End")).toBeUndefined();
    expect(engine.index()).toBe(4);
  });

  it("sends Ctrl/Cmd Home and End to the grid's ends", () => {
    const engine = grid(3, 3);
    engine.focus(1, 1);
    expect(engine.key("Home", { ctrl: true })).toBe(true);
    expect(engine.active()).toEqual({ row: 0, column: 0 });
    expect(engine.key("End", { meta: true })).toBe(true);
    expect(engine.active()).toEqual({ row: 2, column: 2 });
    expect(engine.move("Home", { ctrl: true })).toEqual({ row: 0, column: 0 });
  });

  it("passes over disabled cells at the grid's ends", () => {
    const engine = grid(3, 3, {
      isDisabled: (row, column) => (row === 0 && column === 0) || (row === 2 && column === 2),
    });
    engine.focus(1, 1);
    expect(engine.move("Home", { ctrl: true })).toEqual({ row: 0, column: 1 });
    expect(engine.move("End", { meta: true })).toEqual({ row: 2, column: 1 });
  });

  it("moves a page of rows with PageUp and PageDown", () => {
    const engine = grid(12, 3);
    engine.focus(0, 1);
    expect(engine.move("PageDown")).toEqual({ row: 10, column: 1 });
    expect(engine.index()).toBe(31);
    expect(engine.move("PageDown")).toEqual({ row: 11, column: 1 });
    expect(engine.move("PageDown")).toBeUndefined();
    expect(engine.move("PageUp")).toEqual({ row: 1, column: 1 });
  });

  it("reads its page height from the option", () => {
    const engine = grid(6, 2, { pageRows: () => 2 });
    expect(engine.move("PageDown")).toEqual({ row: 2, column: 0 });
    expect(engine.move("PageUp")).toEqual({ row: 0, column: 0 });
    expect(engine.move("PageUp")).toBeUndefined();
  });

  it("falls back to ten rows for a page height that cannot be one", () => {
    for (const declared of [0, Number.NaN, 0.5]) {
      const engine = grid(20, 1, { pageRows: () => declared });
      expect(engine.move("PageDown")).toEqual({ row: 10, column: 0 });
    }
    const fractional = grid(6, 1, { pageRows: () => 2.9 });
    expect(fractional.move("PageDown")).toEqual({ row: 2, column: 0 });
  });

  it("passes over disabled cells from the page landing row", () => {
    const engine = grid(5, 1, { pageRows: () => 1, isDisabled: (row) => row === 1 });
    expect(engine.move("PageDown")).toEqual({ row: 2, column: 0 });
    expect(engine.move("PageUp")).toEqual({ row: 0, column: 0 });
  });

  it("does not move a page at the end of the column", () => {
    const engine = grid(3, 2);
    engine.focus(2, 0);
    expect(engine.move("PageDown")).toBeUndefined();
    expect(engine.index()).toBe(4);
  });
});

describe("one-column grids", () => {
  it("sends Home and End to the grid's ends, because a row has no interior", () => {
    const engine = grid(5, 1);
    engine.focus(2, 0);
    expect(engine.move("Home")).toEqual({ row: 0, column: 0 });
    expect(engine.move("End")).toEqual({ row: 4, column: 0 });
    expect(engine.index()).toBe(4);
  });

  it("passes over disabled cells on the way to a one-column grid's ends", () => {
    const engine = grid(5, 1, { isDisabled: (row) => row === 0 || row === 4 });
    engine.focus(2, 0);
    expect(engine.move("Home")).toEqual({ row: 1, column: 0 });
    expect(engine.move("End")).toEqual({ row: 3, column: 0 });
  });
});

describe("reading direction", () => {
  it("swaps Left and Right in a right-to-left grid", () => {
    const engine = grid(2, 3, { rtl: true });
    expect(engine.move("ArrowLeft")).toEqual({ row: 0, column: 1 });
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 0 });
    engine.focus(0, 2);
    expect(engine.move("ArrowLeft")).toBeUndefined();
    expect(engine.move("ArrowRight")).toEqual({ row: 0, column: 1 });
  });

  it("lets one call override the engine's direction", () => {
    const rtlEngine = grid(2, 3, { rtl: true });
    expect(rtlEngine.move("ArrowLeft", { rtl: false })).toBeUndefined();
    expect(rtlEngine.move("ArrowRight", { rtl: false })).toEqual({ row: 0, column: 1 });

    const ltrEngine = grid(2, 3);
    expect(ltrEngine.move("ArrowRight", { rtl: true })).toBeUndefined();
    expect(ltrEngine.move("ArrowLeft", { rtl: true })).toEqual({ row: 0, column: 1 });
  });

  it("keeps Up and Down pointing at the same rows in RTL", () => {
    const engine = grid(3, 2, { rtl: true });
    expect(engine.move("ArrowDown")).toEqual({ row: 1, column: 0 });
    expect(engine.move("ArrowUp")).toEqual({ row: 0, column: 0 });
  });
});

describe("handled keys", () => {
  it("reports a handled arrow at the end of a row without moving", () => {
    const engine = grid(2, 2);
    expect(engine.key("ArrowLeft")).toBe(true);
    expect(engine.index()).toBe(0);
  });

  it("reports handled and moves the stop for every movement key", () => {
    const engine = grid(4, 3);
    expect(engine.key("ArrowRight")).toBe(true);
    expect(engine.index()).toBe(1);
    expect(engine.key("ArrowDown")).toBe(true);
    expect(engine.index()).toBe(4);
    expect(engine.key("End")).toBe(true);
    expect(engine.index()).toBe(5);
    expect(engine.key("PageDown")).toBe(true);
    expect(engine.index()).toBe(11);
    expect(engine.key("Home", { ctrl: true })).toBe(true);
    expect(engine.index()).toBe(0);
  });

  it("reports false for an empty grid", () => {
    const engine = grid(0, 3);
    for (const key of ["ArrowRight", "Home", "PageDown"]) {
      expect(engine.key(key)).toBe(false);
    }
  });
});

describe("programmatic moves", () => {
  it("clamps coordinates into the grid", () => {
    const engine = grid(3, 3);
    expect(engine.focus(9, 9)).toEqual({ row: 2, column: 2 });
    expect(engine.focus(-4, -4)).toEqual({ row: 0, column: 0 });
    expect(engine.focus(1.9, 2.2)).toEqual({ row: 1, column: 2 });
    expect(engine.index()).toBe(5);
  });

  it("refuses coordinates that are not numbers", () => {
    const engine = grid(3, 3);
    engine.focus(1, 1);
    expect(engine.focus(Number.NaN, 0)).toBeUndefined();
    expect(engine.focus(0, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(engine.index()).toBe(4);
  });

  it("passes over a disabled cell in reading order", () => {
    const engine = grid(2, 3, { isDisabled: (row, column) => row === 0 && column === 1 });
    expect(engine.focus(0, 1)).toEqual({ row: 0, column: 2 });
    // Off the end of the grid, reading order wraps once rather than refusing.
    const last = grid(2, 3, { isDisabled: (row, column) => row === 1 && column === 2 });
    expect(last.focus(1, 2)).toEqual({ row: 0, column: 0 });
  });

  it("moves the stop to a flat index and clamps it", () => {
    const engine = grid(3, 3);
    engine.setActive(4);
    expect(engine.active()).toEqual({ row: 1, column: 1 });
    engine.setActive(99);
    expect(engine.active()).toEqual({ row: 2, column: 2 });
    engine.setActive(0);
    expect(engine.index()).toBe(0);
  });

  it("leaves the stop alone for a negative or non-finite index", () => {
    const engine = grid(3, 3);
    engine.focus(1, 1);
    engine.setActive(-1);
    expect(engine.index()).toBe(4);
    engine.setActive(Number.NaN);
    expect(engine.index()).toBe(4);
  });

  it("skips a disabled cell when moving to a flat index", () => {
    const engine = grid(3, 3, { isDisabled: (row, column) => row === 1 && column === 1 });
    engine.setActive(4);
    expect(engine.active()).toEqual({ row: 1, column: 2 });
  });
});

describe("shape changes", () => {
  it("re-validates the stop when rows disappear", () => {
    const { engine, shape } = resizeable({ rows: 3, columns: 3 });
    engine.focus(2, 2);
    shape.rows = 1;
    expect(engine.index()).toBe(2);
    expect(engine.active()).toEqual({ row: 0, column: 2 });
  });

  it("re-validates the stop when the active cell becomes disabled", () => {
    const blocked = new Set<string>();
    const engine = grid(2, 3, { isDisabled: (row, column) => blocked.has(row + "," + column) });
    engine.focus(0, 1);
    blocked.add("0,1");
    expect(engine.index()).toBe(2);
    expect(engine.active()).toEqual({ row: 0, column: 2 });
  });

  it("drops the stop for an empty grid and restores the first cell when it returns", () => {
    const { engine, shape } = resizeable({ rows: 2, columns: 2 });
    expect(engine.index()).toBe(0);
    shape.rows = 0;
    expect(engine.index()).toBe(-1);
    shape.rows = 2;
    expect(engine.index()).toBe(0);
  });
});

describe("public surface", () => {
  it("is exported from the package root", () => {
    expect(core.createGridFocus).toBe(createGridFocus);
  });
});