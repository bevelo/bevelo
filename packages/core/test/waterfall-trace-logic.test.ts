import { describe, expect, it } from "vite-plus/test";
import {
  isWaterfallTrace,
  toggleWaterfallTraceExpanded,
  waterfallTraceBarStyle,
  waterfallTraceBranches,
  waterfallTraceIndex,
  waterfallTraceOffset,
  waterfallTraceRange,
  waterfallTraceRows,
  waterfallTraceTicks,
} from "../src";
import type { WaterfallData } from "../src";

const trace: WaterfallData = [
  {
    value: "root",
    start: 0,
    duration: 400,
    children: [
      { value: "a", start: 10, duration: 50 },
      { value: "b", start: 100, duration: 350, children: [{ value: "b1", start: 120, duration: 20 }] },
    ],
  },
  { value: "tail", start: 460, duration: 40 },
];

describe("waterfall trace helpers", () => {
  it("tells a trace from a masonry grid by its data or by content without items", () => {
    expect(isWaterfallTrace(trace, false)).toBe(true);
    expect(isWaterfallTrace([{ id: "x", height: 10 }], true)).toBe(false);
    expect(isWaterfallTrace([], true)).toBe(true);
    expect(isWaterfallTrace(undefined, false)).toBe(false);
  });

  it("indexes nested spans and derives the range from the latest end", () => {
    const index = waterfallTraceIndex(trace);
    expect([...index.keys()]).toEqual(["root", "a", "b", "b1", "tail"]);
    expect(waterfallTraceRange(index.values())).toEqual([0, 500]);
    expect(waterfallTraceRange([{ value: "s", start: 0, duration: 10 }])).toEqual([0, 100]);
    expect(waterfallTraceRange(index.values(), [100, 200])).toEqual([100, 200]);
  });

  it("places bars and ticks on the range without clamping", () => {
    expect(waterfallTraceOffset(50, [0, 200])).toBe(25);
    expect(waterfallTraceOffset(0, [100, 200])).toBe(-100);
    expect(waterfallTraceBarStyle({ value: "x", start: 50, duration: 100 }, [0, 200])).toEqual({
      "--waterfall-start": "25%",
      "--waterfall-size": "50%",
    });
    expect(waterfallTraceTicks([0, 1000]).map((tick) => tick.label)).toEqual(["0 ms", "250 ms", "500 ms", "750 ms", "1000 ms"]);
    expect(waterfallTraceTicks([0, 100], 3).map((tick) => tick.time)).toEqual([0, 50, 100]);
  });

  it("lists branches, toggles expansion and flattens the expanded rows", () => {
    expect(waterfallTraceBranches(trace)).toEqual(["root", "b"]);
    expect(toggleWaterfallTraceExpanded(["root"], "b")).toEqual(["root", "b"]);
    expect(toggleWaterfallTraceExpanded(["root", "b"], "root")).toEqual(["b"]);
    expect(waterfallTraceRows(trace, ["root"]).map((row) => [row.item.value, row.depth, row.index])).toEqual([
      ["root", 0, 0],
      ["a", 1, 1],
      ["b", 1, 2],
      ["tail", 0, 3],
    ]);
    expect(waterfallTraceRows(trace, new Set(["root", "b"])).map((row) => row.item.value)).toEqual(["root", "a", "b", "b1", "tail"]);
    expect(waterfallTraceRows([1, 2, 3, 4], 1, 2)).toEqual([2, 3]);
  });
});
