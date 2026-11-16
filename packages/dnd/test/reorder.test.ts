import { describe, expect, it } from "vite-plus/test";
import { arrayMove, dropIndexAt, moveWithin, reorder } from "../src/reorder";
import type { Rect } from "../src/geometry";

// A vertical column of 40px-tall rows at x=0, so centres are 20, 60, 100, ...
const column = (count: number, height = 40): Rect[] =>
  Array.from({ length: count }, (_, index) => ({
    x: 0,
    y: index * height,
    width: 100,
    height,
  }));

describe("reorder", () => {
  it("moves an item down and keeps everything else in order", () => {
    expect(reorder(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    const input = ["a", "b", "c"];
    reorder(input, 0, 2);
    expect(input).toEqual(["a", "b", "c"]); // never mutated
  });

  it("moves an item up", () => {
    expect(reorder(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("supports moving to the first and last slot", () => {
    expect(reorder(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorder(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });

  it("returns an unchanged copy for no-op moves", () => {
    expect(reorder(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(reorder([], 0, 0)).toEqual([]);
  });

  it("returns an unchanged copy for out-of-range and non-integer indices", () => {
    expect(reorder(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
    expect(reorder(["a", "b", "c"], 0, 3)).toEqual(["a", "b", "c"]);
    expect(reorder(["a", "b", "c"], 3, 0)).toEqual(["a", "b", "c"]);
    expect(reorder(["a", "b", "c"], 0.5, 1)).toEqual(["a", "b", "c"]);
    expect(reorder(["a", "b", "c"], 0, Number.NaN)).toEqual(["a", "b", "c"]);
  });
});

describe("arrayMove", () => {
  it("is the permutation every host's commit handler writes, by name", () => {
    expect(arrayMove(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(arrayMove(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("agrees with reorder wherever both name a slot", () => {
    const items = ["a", "b", "c", "d"];
    for (let from = 0; from < items.length; from += 1) {
      for (let to = 0; to < items.length; to += 1) {
        expect(arrayMove(items, from, to)).toEqual(reorder(items, from, to));
      }
    }
  });

  it("counts a negative index back from the end, as the reference does", () => {
    expect(arrayMove(["a", "b", "c"], 0, -1)).toEqual(["b", "c", "a"]);
    expect(arrayMove(["a", "b", "c"], 2, -2)).toEqual(["a", "c", "b"]);
  });

  it("appends for the index just past the end", () => {
    expect(arrayMove(["a", "b", "c"], 0, 3)).toEqual(["b", "c", "a"]);
    expect(arrayMove(["a", "b", "c"], 2, 3)).toEqual(["a", "b", "c"]);
  });

  it("returns an unchanged copy for indices that name no slot", () => {
    expect(arrayMove(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
    expect(arrayMove(["a", "b", "c"], 3, 0)).toEqual(["a", "b", "c"]);
    expect(arrayMove(["a", "b", "c"], 0, 9)).toEqual(["a", "b", "c"]);
    expect(arrayMove(["a", "b", "c"], 0, -9)).toEqual(["a", "b", "c"]);
    expect(arrayMove(["a", "b", "c"], 0.5, 1)).toEqual(["a", "b", "c"]);
    expect(arrayMove(["a", "b", "c"], 0, Number.NaN)).toEqual(["a", "b", "c"]);
  });

  it("never mutates the array it is given", () => {
    const items = ["a", "b", "c"];
    const moved = arrayMove(items, 0, 2);
    expect(items).toEqual(["a", "b", "c"]);
    expect(moved).not.toBe(items);
  });
});

describe("moveWithin", () => {
  it("moves the item from its slot centre to the destination centre", () => {
    const move = moveWithin(column(4), 0, 2);
    expect(move?.moved).toEqual({ from: 0, to: 2, dx: 0, dy: 80 });
  });

  it("displaces the passed rows one slot towards the gap, in list order", () => {
    const move = moveWithin(column(4), 0, 2);
    expect(move?.displaced).toEqual([
      { from: 1, to: 0, dx: 0, dy: -40 },
      { from: 2, to: 1, dx: 0, dy: -40 },
    ]);
  });

  it("displaces the passed rows downwards when the move goes up", () => {
    const move = moveWithin(column(4), 3, 1);
    expect(move?.moved).toEqual({ from: 3, to: 1, dx: 0, dy: -80 });
    expect(move?.displaced).toEqual([
      { from: 1, to: 2, dx: 0, dy: 40 },
      { from: 2, to: 3, dx: 0, dy: 40 },
    ]);
  });

  it("works on a horizontal rail by the same centre-to-centre rule", () => {
    const row: Rect[] = Array.from({ length: 4 }, (_, index) => ({
      x: index * 50,
      y: 0,
      width: 50,
      height: 20,
    }));
    const move = moveWithin(row, 1, 3);
    expect(move?.moved).toEqual({ from: 1, to: 3, dx: 100, dy: 0 });
    expect(move?.displaced).toEqual([
      { from: 2, to: 1, dx: -50, dy: 0 },
      { from: 3, to: 2, dx: -50, dy: 0 },
    ]);
  });

  it("keeps the perpendicular component when rects are laid out in a grid", () => {
    const grid: Rect[] = [
      { x: 0, y: 0, width: 40, height: 40 },
      { x: 60, y: 0, width: 40, height: 40 },
      { x: 120, y: 80, width: 40, height: 40 },
    ];
    const move = moveWithin(grid, 0, 2);
    // Centre (20,20) -> (140,100).
    expect(move?.moved).toEqual({ from: 0, to: 2, dx: 120, dy: 80 });
    expect(move?.displaced).toEqual([
      { from: 1, to: 0, dx: -60, dy: 0 },
      { from: 2, to: 1, dx: -60, dy: -80 },
    ]);
  });

  it("reports a zero-length move for a no-op", () => {
    expect(moveWithin(column(3), 1, 1)).toEqual({
      moved: { from: 1, to: 1, dx: 0, dy: 0 },
      displaced: [],
    });
  });

  it("is undefined for moves the list cannot animate", () => {
    expect(moveWithin(column(3), -1, 1)).toBeUndefined();
    expect(moveWithin(column(3), 0, 3)).toBeUndefined();
    expect(moveWithin(column(3), 0.5, 1)).toBeUndefined();
    expect(moveWithin([], 0, 0)).toBeUndefined();
  });

  it("propagates a broken measurement as NaN rather than throwing", () => {
    const broken = column(2);
    broken[0] = { x: 0, y: Number.NaN, width: 100, height: 40 };
    const move = moveWithin(broken, 0, 1);
    expect(Number.isNaN(move?.moved.dy)).toBe(true);
  });
});

describe("dropIndexAt", () => {
  it("counts the midpoints the point has passed", () => {
    const rects = column(3); // centres 20, 60, 100
    expect(dropIndexAt(rects, { x: 50, y: 0 }, "vertical")).toBe(0);
    expect(dropIndexAt(rects, { x: 50, y: 20 }, "vertical")).toBe(1);
    expect(dropIndexAt(rects, { x: 50, y: 59 }, "vertical")).toBe(1);
    expect(dropIndexAt(rects, { x: 50, y: 60 }, "vertical")).toBe(2);
    expect(dropIndexAt(rects, { x: 50, y: 500 }, "vertical")).toBe(3);
  });

  it("counts a point exactly on a midpoint as past it", () => {
    expect(dropIndexAt(column(2), { x: 0, y: 20 }, "vertical")).toBe(1);
  });

  it("reads the horizontal axis on a rail", () => {
    const rail = column(3).map((_, index) => ({ x: index * 40, y: 0, width: 40, height: 20 }));
    expect(dropIndexAt(rail, { x: 0, y: 99 }, "horizontal")).toBe(0);
    expect(dropIndexAt(rail, { x: 20, y: 99 }, "horizontal")).toBe(1);
    expect(dropIndexAt(rail, { x: 100, y: 99 }, "horizontal")).toBe(3);
  });

  it("returns 0 for an empty list", () => {
    expect(dropIndexAt([], { x: 10, y: 10 }, "vertical")).toBe(0);
  });

  it("returns 0 for a broken point", () => {
    expect(dropIndexAt(column(3), { x: Number.NaN, y: Number.NaN }, "vertical")).toBe(0);
  });

  it("skips a broken rect rather than letting it decide the slot", () => {
    const rects = column(3);
    rects[1] = { x: 0, y: Number.NaN, width: 100, height: 40 };
    expect(dropIndexAt(rects, { x: 0, y: 500 }, "vertical")).toBe(2);
  });
});
