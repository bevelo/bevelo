import { describe, expect, it } from "vite-plus/test";
import { dragDelta, dragPoint } from "../../src/foundation/direct-manipulation/drag";
import { insetRect } from "../../src/foundation/direct-manipulation/geometry";
import type { Point } from "../../src/foundation/direct-manipulation/geometry";

const start: Point = { x: 10, y: 20 };

describe("dragPoint", () => {
  it("adds the delta to the start", () => {
    expect(dragPoint(start, { x: 5, y: -3 })).toEqual({ x: 15, y: 17 });
  });

  it("moves nothing for a delta of nothing", () => {
    expect(dragPoint(start, { x: 0, y: 0 })).toEqual(start);
  });

  it("keeps the element on its rail when an axis is locked", () => {
    expect(dragPoint(start, { x: 5, y: -3 }, { axis: "x" })).toEqual({ x: 15, y: 20 });
    expect(dragPoint(start, { x: 5, y: -3 }, { axis: "y" })).toEqual({ x: 10, y: 17 });
  });

  it("snaps the resulting position, not the movement", () => {
    // The element lands on the grid line it is nearest to, which is what a board
    // of cards expects; snapping the delta instead would leave it off-grid by
    // however far its start happened to be.
    expect(dragPoint({ x: 3, y: 4 }, { x: 2, y: 2 }, { grid: 10 })).toEqual({ x: 10, y: 10 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 7, y: 12 }, { grid: 10 })).toEqual({ x: 10, y: 10 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 6, y: 6 }, { grid: 4 })).toEqual({ x: 8, y: 8 });
  });

  it("reads a broken grid as no grid", () => {
    expect(dragPoint(start, { x: 5, y: 5 }, { grid: 0 })).toEqual({ x: 15, y: 25 });
    expect(dragPoint(start, { x: 5, y: 5 }, { grid: -10 })).toEqual({ x: 15, y: 25 });
    expect(dragPoint(start, { x: 5, y: 5 }, { grid: Number.NaN })).toEqual({ x: 15, y: 25 });
  });

  it("keeps the position inside its bounds", () => {
    const bounds = { x: 0, y: 0, width: 50, height: 50 };
    expect(dragPoint({ x: 0, y: 0 }, { x: 100, y: 100 }, { bounds })).toEqual({ x: 50, y: 50 });
    expect(dragPoint({ x: 50, y: 50 }, { x: -100, y: -100 }, { bounds })).toEqual({ x: 0, y: 0 });
  });

  it("pins a point to a range with no room rather than letting it drift", () => {
    const bounds = { x: 10, y: 20, width: 0, height: 0 };
    expect(dragPoint({ x: 0, y: 0 }, { x: 100, y: 100 }, { bounds })).toEqual({ x: 10, y: 20 });
  });

  it("clamps after snapping, so a snap cannot leave the bounds", () => {
    const bounds = { x: 0, y: 0, width: 45, height: 45 };
    expect(dragPoint({ x: 0, y: 0 }, { x: 100, y: 100 }, { bounds, grid: 10 })).toEqual({
      x: 45,
      y: 45,
    });
  });

  it("takes the bounds a caller insets by the element's own size", () => {
    const container = { x: 0, y: 0, width: 100, height: 100 };
    const bounds = insetRect(container, { width: 20, height: 20 });
    expect(bounds).toEqual({ x: 0, y: 0, width: 80, height: 80 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 500, y: 500 }, { bounds })).toEqual({ x: 80, y: 80 });
  });

  it("ignores broken bounds instead of freezing the element at NaN", () => {
    const bounds = { x: 0, y: 0, width: Number.NaN, height: 50 };
    expect(dragPoint(start, { x: 5, y: 5 }, { bounds })).toEqual({ x: 15, y: 25 });
  });

  it("projects the movement onto the aspect direction", () => {
    // A 2:1 drag moves along the line (2, 1): ten pixels right is eight right and
    // four down, which is the shape a user drawing a 2:1 box traces.
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 0 }, { aspect: 2 })).toEqual({ x: 8, y: 4 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 0, y: 10 }, { aspect: 2 })).toEqual({ x: 4, y: 2 });
  });

  it("reads a zero aspect as a vertical line and a broken one as no aspect", () => {
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 7 }, { aspect: 0 })).toEqual({ x: 0, y: 7 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 0, y: 10 }, { aspect: 0 })).toEqual({ x: 0, y: 10 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 7 }, { aspect: Number.NaN })).toEqual({ x: 10, y: 7 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 7 }, { aspect: -2 })).toEqual({ x: 10, y: 7 });
  });

  it("drops the aspect on a locked axis, because a rail cannot follow it", () => {
    // The ratio cannot be honoured on a rail, and projecting first would move the
    // element along the rail by the part the ratio invented: a purely horizontal
    // drag under a y lock must not move it at all.
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 0 }, { axis: "y", aspect: 2 })).toEqual({ x: 0, y: 0 });
    expect(dragPoint({ x: 0, y: 0 }, { x: 10, y: 7 }, { axis: "x", aspect: 2 })).toEqual({ x: 10, y: 0 });
  });

  it("combines the aspect, the grid and the bounds", () => {
    const result = dragPoint({ x: 0, y: 0 }, { x: 30, y: 0 }, { aspect: 2, grid: 5 });
    expect(result).toEqual({ x: 25, y: 10 });
    const bounded = dragPoint({ x: 0, y: 0 }, { x: 30, y: 0 }, {
      aspect: 2,
      grid: 5,
      bounds: { x: 0, y: 0, width: 15, height: 15 },
    });
    expect(bounded).toEqual({ x: 15, y: 10 });
  });

  it("answers the start unchanged for a broken delta or start", () => {
    expect(dragPoint(start, { x: Number.NaN, y: 0 })).toEqual(start);
    expect(dragPoint(start, { x: Number.POSITIVE_INFINITY, y: 0 })).toEqual(start);
    const broken = dragPoint({ x: Number.NaN, y: 0 }, { x: 5, y: 5 });
    expectNumber(broken.x, Number.NaN);
  });

  it("handles huge distances without losing the position", () => {
    expect(dragPoint({ x: 1e6, y: 1e6 }, { x: 1e9, y: -1e9 })).toEqual({ x: 1e9 + 1e6, y: 1e6 - 1e9 });
  });

  it("is a pure function: the second call answers the same", () => {
    expect(dragPoint(start, { x: 3, y: 4 }, { grid: 5 })).toEqual(
      dragPoint(start, { x: 3, y: 4 }, { grid: 5 }),
    );
    expect(start).toEqual({ x: 10, y: 20 });
  });
});

describe("dragDelta", () => {
  it("constrains a delta without a start point", () => {
    expect(dragDelta({ x: 5, y: -3 })).toEqual({ x: 5, y: -3 });
    expect(dragDelta({ x: 5, y: -3 }, { axis: "x" })).toEqual({ x: 5, y: 0 });
    expect(dragDelta({ x: 10, y: 0 }, { aspect: 2 })).toEqual({ x: 8, y: 4 });
  });

  it("answers no movement for a broken delta", () => {
    expect(dragDelta({ x: Number.NaN, y: 1 })).toEqual({ x: 0, y: 0 });
  });

  it("is the same delta dragPoint adds", () => {
    const delta = { x: 12, y: -7 };
    const constraints = { axis: "x" as const, grid: 4 };
    const moved = dragDelta(delta, constraints);
    expect(dragPoint({ x: 0, y: 0 }, delta, constraints)).toEqual({
      x: Math.round(moved.x / 4) * 4,
      y: Math.round(moved.y / 4) * 4,
    });
  });
});

function expectNumber(actual: number, expected: number): void {
  if (Number.isNaN(expected)) {
    expect(Number.isNaN(actual)).toBe(true);
    return;
  }
  expect(actual).toBe(expected);
}
