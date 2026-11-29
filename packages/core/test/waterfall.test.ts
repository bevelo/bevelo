import { describe, expect, it } from "vite-plus/test";
import {
  layoutWaterfall,
  visibleWaterfallItems,
  waterfallColumns,
  waterfallContentHeight,
} from "../src/primitives/waterfall-logic";
import type { WaterfallItem } from "../src/primitives/waterfall-logic";

const ITEMS: WaterfallItem[] = [
  { id: "a", height: 100 },
  { id: "b", height: 50 },
  { id: "c", height: 30 },
  { id: "d", height: 20 },
];

describe("waterfall layout", () => {
  it("returns nothing for no items", () => {
    expect(layoutWaterfall([], 3, 8)).toEqual([]);
    expect(waterfallContentHeight([])).toBe(0);
  });

  it("places the first items in the first columns", () => {
    const placements = layoutWaterfall(ITEMS, 2, 0);
    expect(placements).toEqual([
      { id: "a", column: 0, top: 0, height: 100 },
      { id: "b", column: 1, top: 0, height: 50 },
      { id: "c", column: 1, top: 50, height: 30 },
      { id: "d", column: 1, top: 80, height: 20 },
    ]);
  });

  it("always picks the shortest column", () => {
    const placements = layoutWaterfall(ITEMS, 3, 0);
    // a fills column 0 (100), b column 1 (50), c column 2 (30); d picks the
    // shortest bottom, which is c's column.
    expect(placements.map((placement) => placement.column)).toEqual([0, 1, 2, 2]);
    expect(placements[3]?.top).toBe(30);
  });

  it("breaks ties to the leftmost column", () => {
    const placed = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
        { id: "three", height: 10 },
      ],
      3,
      0,
    );
    expect(placed.map((placement) => placement.column)).toEqual([0, 1, 2]);
    const tie = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
        { id: "three", height: 10 },
      ],
      2,
      0,
    );
    expect(tie.map((placement) => placement.column)).toEqual([0, 1, 0]);
  });

  it("adds the gap below every item, not above the first", () => {
    const placed = layoutWaterfall(
      [
        { id: "one", height: 10 },
        { id: "two", height: 10 },
      ],
      1,
      6,
    );
    expect(placed[0]?.top).toBe(0);
    expect(placed[1]?.top).toBe(16);
    expect(waterfallContentHeight(placed)).toBe(26);
  });

  it("normalises silly column counts and heights", () => {
    expect(waterfallColumns(0)).toBe(1);
    expect(waterfallColumns(-3)).toBe(1);
    expect(waterfallColumns(Number.NaN)).toBe(1);
    expect(waterfallColumns(2.9)).toBe(2);
    const placed = layoutWaterfall(
      [
        { id: "nan", height: Number.NaN },
        { id: "negative", height: -20 },
        { id: "infinite", height: Number.POSITIVE_INFINITY },
      ],
      1,
      Number.NaN,
    );
    expect(placed.map((placement) => placement.height)).toEqual([0, 0, 0]);
    expect(placed.map((placement) => placement.top)).toEqual([0, 0, 0]);
  });

  it("keeps input order in the result", () => {
    const shuffled: WaterfallItem[] = [
      { id: "tall", height: 300 },
      { id: "short", height: 10 },
      { id: "middle", height: 100 },
    ];
    const placed = layoutWaterfall(shuffled, 2, 4);
    expect(placed.map((placement) => placement.id)).toEqual(["tall", "short", "middle"]);
  });
});

describe("waterfall visibility", () => {
  const placements = layoutWaterfall(ITEMS, 2, 0);

  it("reports the items intersecting the scroll window", () => {
    expect(visibleWaterfallItems(placements, 0, 100)).toEqual(["a", "b", "c", "d"]);
    // "a" is 100 tall, so a window starting at 60 still intersects it.
    expect(visibleWaterfallItems(placements, 60, 50)).toEqual(["a", "c", "d"]);
    expect(visibleWaterfallItems(placements, 200, 50)).toEqual([]);
  });

  it("treats a zero viewport as seeing nothing", () => {
    expect(visibleWaterfallItems(placements, 0, 0)).toEqual([]);
    expect(visibleWaterfallItems(placements, 0, Number.NaN)).toEqual([]);
  });

  it("counts a box that starts exactly at the window's bottom edge as hidden", () => {
    expect(visibleWaterfallItems([{ id: "edge", column: 0, top: 100, height: 10 }], 0, 100)).toEqual(
      [],
    );
    expect(visibleWaterfallItems([{ id: "edge", column: 0, top: 100, height: 10 }], 99, 100)).toEqual([
      "edge",
    ]);
  });
});

