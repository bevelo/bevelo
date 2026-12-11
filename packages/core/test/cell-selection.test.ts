import { describe, expect, it } from "vite-plus/test";

import { createCellSelection } from "../src/cell-selection";

describe("createCellSelection", () => {
  it("activates one cell as a collapsed range", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });

    expect(selection.activate(2, 1)).toEqual({ row: 2, column: 1 });
    expect(selection.active()).toEqual({ row: 2, column: 1 });
    expect(selection.anchor()).toEqual({ row: 2, column: 1 });
    expect(selection.range()).toEqual({
      anchor: { row: 2, column: 1 },
      end: { row: 2, column: 1 },
    });
  });

  it("extends the active edge with Shift while preserving the anchor", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);

    expect(selection.key("ArrowDown", { shift: true })).toBe(true);
    expect(selection.key("ArrowRight", { shift: true })).toBe(true);

    expect(selection.active()).toEqual({ row: 3, column: 2 });
    expect(selection.anchor()).toEqual({ row: 2, column: 1 });
    expect(selection.range()).toEqual({
      anchor: { row: 2, column: 1 },
      end: { row: 3, column: 2 },
    });
  });

  it("collapses the range on a plain movement", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);
    selection.key("ArrowDown", { shift: true });

    expect(selection.key("ArrowRight")).toBe(true);
    expect(selection.active()).toEqual({ row: 3, column: 2 });
    expect(selection.range()).toEqual({
      anchor: { row: 3, column: 2 },
      end: { row: 3, column: 2 },
    });
  });

  it("moves through reading order with Tab and lets focus escape at the end", () => {
    const selection = createCellSelection({ rows: () => 2, columns: () => 3 });
    selection.activate(0, 2);

    expect(selection.key("Tab")).toBe(true);
    expect(selection.active()).toEqual({ row: 1, column: 0 });
    expect(selection.key("Tab", { shift: true })).toBe(true);
    expect(selection.active()).toEqual({ row: 0, column: 2 });
    selection.activate(1, 2);
    expect(selection.key("Tab")).toBe(false);
    expect(selection.active()).toEqual({ row: 1, column: 2 });
  });

  it("moves Enter down and Shift+Enter up without extending the range", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);
    selection.key("ArrowDown", { shift: true });

    expect(selection.key("Enter", { shift: true })).toBe(true);
    expect(selection.active()).toEqual({ row: 2, column: 1 });
    expect(selection.range()).toEqual({
      anchor: { row: 2, column: 1 },
      end: { row: 2, column: 1 },
    });
    expect(selection.key("Enter")).toBe(true);
    expect(selection.active()).toEqual({ row: 3, column: 1 });
  });

  it("uses grid movement geometry for Home End pages RTL and disabled cells", () => {
    const selection = createCellSelection({
      rows: () => 30,
      columns: () => 5,
      isDisabled: (row, column) => row === 2 && column === 2,
    });
    selection.activate(2, 1);

    expect(selection.key("ArrowRight")).toBe(true);
    expect(selection.active()).toEqual({ row: 2, column: 3 });
    expect(selection.key("Home")).toBe(true);
    expect(selection.active()).toEqual({ row: 2, column: 0 });
    expect(selection.key("End", { ctrl: true, shift: true })).toBe(true);
    expect(selection.active()).toEqual({ row: 29, column: 4 });
    expect(selection.range()).toEqual({
      anchor: { row: 2, column: 0 },
      end: { row: 29, column: 4 },
    });
    expect(selection.key("PageUp")).toBe(true);
    expect(selection.active()).toEqual({ row: 19, column: 4 });
  });

  it("clamps the active cell when the host shrinks the grid", () => {
    let rows = 10;
    const selection = createCellSelection({ rows: () => rows, columns: () => 5 });
    selection.activate(9, 1);
    rows = 5;

    expect(selection.key("ArrowUp")).toBe(true);
    expect(selection.active()).toEqual({ row: 3, column: 1 });
    expect(selection.range()).toEqual({
      anchor: { row: 3, column: 1 },
      end: { row: 3, column: 1 },
    });
  });

  it("swaps horizontal arrows in RTL", () => {
    const selection = createCellSelection({ rows: () => 3, columns: () => 5, rtl: true });
    selection.activate(1, 2);

    expect(selection.key("ArrowLeft")).toBe(true);
    expect(selection.active()).toEqual({ row: 1, column: 3 });
    expect(selection.key("ArrowRight")).toBe(true);
    expect(selection.active()).toEqual({ row: 1, column: 2 });
  });

  it("replaces the range for a pointer gesture and keeps the active cell at the anchor", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });

    selection.select({
      anchor: { row: 2, column: 1 },
      end: { row: 4, column: 3 },
    });

    expect(selection.active()).toEqual({ row: 2, column: 1 });
    expect(selection.range()).toEqual({
      anchor: { row: 2, column: 1 },
      end: { row: 4, column: 3 },
    });
  });

  it("collapses a multi-cell range on Escape", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);
    selection.key("ArrowDown", { shift: true });

    expect(selection.key("Escape")).toBe(true);
    expect(selection.range()).toEqual({
      anchor: { row: 3, column: 1 },
      end: { row: 3, column: 1 },
    });
  });

  it("leaves Escape unhandled when the range is already collapsed", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);

    expect(selection.key("Escape")).toBe(false);
    expect(selection.active()).toEqual({ row: 2, column: 1 });
  });

  it("ignores editing and platform modifier combinations the host owns", () => {
    const selection = createCellSelection({ rows: () => 10, columns: () => 5 });
    selection.activate(2, 1);

    expect(selection.key("ArrowDown", { ctrl: true })).toBe(false);
    expect(selection.key("ArrowDown", { meta: true })).toBe(false);
    expect(selection.key("ArrowDown", { alt: true })).toBe(false);
    expect(selection.active()).toEqual({ row: 2, column: 1 });
  });
});
