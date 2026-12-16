import { describe, expect, it } from "vite-plus/test";
import type { CellBounds } from "../src/foundation/cells";
import { reachCellFill } from "../src/foundation/cell-fill";
import type { CellFillAxis } from "../src/foundation/cell-fill";

const source: CellBounds = { top: 1, bottom: 2, left: 1, right: 2 };

describe("reachCellFill", () => {
  it.each([
    ["inside the source", { row: 2, column: 2 }, "vertical", undefined, undefined, "vertical"],
    ["inside the source keeps a horizontal axis", { row: 1, column: 1 }, "horizontal", undefined, undefined, "horizontal"],
    ["straight down", { row: 4, column: 2 }, "vertical", "down", { top: 3, bottom: 4, left: 1, right: 2 }, "vertical"],
    ["straight up", { row: 0, column: 1 }, "vertical", "up", { top: 0, bottom: 0, left: 1, right: 2 }, "vertical"],
    ["straight left", { row: 2, column: 0 }, "vertical", "left", { top: 1, bottom: 2, left: 0, right: 0 }, "horizontal"],
    ["straight right", { row: 1, column: 3 }, "vertical", "right", { top: 1, bottom: 2, left: 3, right: 3 }, "horizontal"],
    ["larger vertical distance wins diagonally", { row: 4, column: 3 }, "horizontal", "down", { top: 3, bottom: 4, left: 1, right: 2 }, "vertical"],
    ["larger horizontal distance wins diagonally", { row: 3, column: 4 }, "vertical", "right", { top: 1, bottom: 2, left: 3, right: 4 }, "horizontal"],
    ["a tie keeps a vertical axis", { row: 3, column: 3 }, "vertical", "down", { top: 3, bottom: 3, left: 1, right: 2 }, "vertical"],
    ["a tie keeps a horizontal axis", { row: 3, column: 3 }, "horizontal", "right", { top: 1, bottom: 2, left: 3, right: 3 }, "horizontal"],
    ["a tie above and left keeps a vertical axis", { row: 0, column: 0 }, "vertical", "up", { top: 0, bottom: 0, left: 1, right: 2 }, "vertical"],
    ["a tie above and left keeps a horizontal axis", { row: 0, column: 0 }, "horizontal", "left", { top: 1, bottom: 2, left: 0, right: 0 }, "horizontal"],
  ] as const)("%s", (_name, hit, axis, direction, fillBounds, nextAxis) => {
    const reach = reachCellFill(source, hit, axis as CellFillAxis);
    expect(reach.direction).toBe(direction);
    expect(reach.fillBounds).toEqual(fillBounds);
    expect(reach.axis).toBe(nextAxis);
  });

  it("returns the source plus the new cells as the result rectangle", () => {
    expect(reachCellFill(source, { row: 4, column: 2 }, "vertical").resultBounds).toEqual({
      top: 1,
      bottom: 4,
      left: 1,
      right: 2,
    });
    expect(reachCellFill(source, { row: 1, column: 1 }, "vertical").resultBounds).toEqual(source);
  });

  it("returns the source itself as the result when nothing is filled", () => {
    const reach = reachCellFill(source, { row: 1, column: 2 }, "vertical");
    expect(reach.fillBounds).toBeUndefined();
    expect(reach.resultBounds).toEqual(source);
  });

  it("handles a one-cell source the same way as a rectangle", () => {
    const cell: CellBounds = { top: 3, bottom: 3, left: 2, right: 2 };
    expect(reachCellFill(cell, { row: 5, column: 2 }, "vertical").fillBounds).toEqual({
      top: 4,
      bottom: 5,
      left: 2,
      right: 2,
    });
    expect(reachCellFill(cell, { row: 3, column: 0 }, "vertical").fillBounds).toEqual({
      top: 3,
      bottom: 3,
      left: 0,
      right: 1,
    });
  });
});
