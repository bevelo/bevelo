import { describe, expect, it } from "vite-plus/test";
import { applySort, sortableStrategy } from "../src/sortable";
import type { DragItem } from "../src/sortable";
import { closestCenter } from "../src/collision";
import type { CollisionInput } from "../src/collision";
import type { Rect } from "../src/geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

const item = (id: string, y: number): DragItem => ({ id, rect: rect(0, y, 100, 100) });

describe("applySort", () => {
  const items = [item("a", 0), item("b", 100), item("c", 200), item("d", 300)];

  it("moves the active item down onto the over item's slot", () => {
    expect(applySort(items, "a", "c")).toEqual(["b", "c", "a", "d"]);
  });

  it("moves the active item up onto the over item's slot", () => {
    expect(applySort(items, "d", "b")).toEqual(["a", "d", "b", "c"]);
  });

  it("keeps the other items' relative order", () => {
    expect(applySort(items, "b", "d")).toEqual(["a", "c", "d", "b"]);
  });

  it("returns the order unchanged when the ids are missing or equal", () => {
    expect(applySort(items, "a", "a")).toEqual(["a", "b", "c", "d"]);
    expect(applySort(items, "nope", "b")).toEqual(["a", "b", "c", "d"]);
    expect(applySort(items, "b", "nope")).toEqual(["a", "b", "c", "d"]);
  });

  it("handles an empty list and a single item", () => {
    expect(applySort([], "a", "b")).toEqual([]);
    expect(applySort([item("a", 0)], "a", "a")).toEqual(["a"]);
  });

  it("never mutates the input and always returns a new array", () => {
    const source = [item("a", 0), item("b", 100)];
    const result = applySort(source, "a", "b");
    expect(source.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result).not.toBe(source as unknown as string[]);
    expect(result).toEqual(["b", "a"]);
  });
});

describe("sortableStrategy", () => {
  const input = (active: Rect, candidates: readonly { id: string; rect: Rect }[]): CollisionInput => ({
    active: { id: "active", rect: active },
    candidates,
  });

  it("ignores a candidate off the vertical list's axis", () => {
    // "aside" has the same centre y as the active rect, so plain centre distance
    // would pick it; the vertical strategy must prefer the row it shares a column
    // with, which is what "before/after in a list" means.
    const hit = sortableStrategy("vertical")(
      input(rect(0, 100, 100, 40), [
        { id: "aside", rect: rect(300, 100, 100, 40) },
        { id: "row-above", rect: rect(0, 0, 100, 40) },
      ]),
    );
    expect(hit?.id).toBe("row-above");
    expect(hit?.score).toBe(100);
  });

  it("falls back to the axis distance when nothing shares the axis", () => {
    const hit = sortableStrategy("vertical")(
      input(rect(0, 100, 100, 40), [
        { id: "aside", rect: rect(300, 40, 100, 40) },
        { id: "aside-far", rect: rect(300, 400, 100, 40) },
      ]),
    );
    expect(hit?.id).toBe("aside");
  });

  it("mirrors the same rule horizontally", () => {
    const hit = sortableStrategy("horizontal")(
      input(rect(100, 0, 40, 100), [
        { id: "below", rect: rect(100, 300, 40, 100) },
        { id: "before", rect: rect(0, 0, 40, 100) },
      ]),
    );
    expect(hit?.id).toBe("before");
    expect(hit?.score).toBe(100);
  });

  it("defers to closestCenter for a grid", () => {
    const grid = input(rect(0, 0, 100, 100), [
      { id: "far", rect: rect(500, 500, 100, 100) },
      { id: "near", rect: rect(120, 0, 100, 100) },
    ]);
    expect(sortableStrategy("grid")(grid)).toEqual(closestCenter(grid));
  });

  it("is undefined with no candidates", () => {
    expect(sortableStrategy("vertical")(input(rect(0, 0, 10, 10), []))).toBeUndefined();
    expect(sortableStrategy("horizontal")(input(rect(0, 0, 10, 10), []))).toBeUndefined();
  });
});
