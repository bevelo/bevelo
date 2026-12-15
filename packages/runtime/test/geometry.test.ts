// The shared geometry: the keyed item track a drag hit-tests against, the slot lookup
// for multi-lane grids, and the autoscroll velocity ramp.

import { describe, expect, it } from "vite-plus/test";
import {
  autoscrollVelocity,
  axisSize,
  axisStart,
  clamp,
  defaultAutoscroll,
  emptyTrack,
  intersection,
  pointInPolygon,
  rectsOverlap,
  samePoint,
  sameRect,
  slotAt,
  trackFromRects,
  type Rect,
} from "../src/pure/geometry";

/** A vertical list of rows of the given heights, stacked from y = 0. */
function stacked(heights: Record<string, number>): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  let y = 0;
  for (const [key, height] of Object.entries(heights)) {
    rects.set(key, { x: 0, y, width: 200, height });
    y += height;
  }
  return rects;
}

describe("trackFromRects", () => {
  it("orders slots by the keys given, skipping keys with no rect", () => {
    const rects = stacked({ a: 10, b: 20, c: 30 });
    const track = trackFromRects(["a", "ghost", "b", "c"], (key) => rects.get(key), "y", 7);

    expect(track.count).toBe(3);
    expect([0, 1, 2].map((i) => track.keyAt(i))).toEqual(["a", "b", "c"]);
    expect(track.indexOf("ghost")).toBe(-1);
    expect(track.version).toBe(7);
    expect(track.total).toBe(60);
    expect([0, 1, 2].map((i) => [track.startOf(i), track.sizeOf(i)])).toEqual([[0, 10], [10, 20], [30, 30]]);
  });

  it("keeps keyAt and indexOf inverse and throws outside the track", () => {
    const rects = stacked({ a: 10, b: 10 });
    const track = trackFromRects(["a", "b"], (key) => rects.get(key), "y", 1);
    for (let i = 0; i < track.count; i += 1) expect(track.indexOf(track.keyAt(i))).toBe(i);
    expect(() => track.keyAt(2)).toThrow(RangeError);
  });

  it("keeps exact measured content rects for target projections", () => {
    const rects = new Map<string, Rect>([
      ["a", { x: 24, y: 10, width: 176, height: 10 }],
      ["b", { x: 48, y: 30, width: 152, height: 20 }],
    ]);
    const track = trackFromRects(["a", "b"], (key) => rects.get(key), "y", 1);

    expect(track.rectOf?.(0)).toEqual({ x: 24, y: 10, width: 176, height: 10 });
    expect(track.rectOf?.(1)).toEqual({ x: 48, y: 30, width: 152, height: 20 });
    expect(() => track.rectOf?.(2)).toThrow(RangeError);
  });

  it("answers indexAt with the row containing the offset, clamped at both ends", () => {
    const rects = stacked({ a: 10, b: 20, c: 30 });
    const track = trackFromRects(["a", "b", "c"], (key) => rects.get(key), "y", 1);
    expect(track.indexAt(-50)).toBe(0);
    expect(track.indexAt(0)).toBe(0);
    expect(track.indexAt(9.9)).toBe(0);
    expect(track.indexAt(10)).toBe(1);
    expect(track.indexAt(29)).toBe(1);
    expect(track.indexAt(45)).toBe(2);
    expect(track.indexAt(10_000)).toBe(2);
  });

  it("keeps row starts non-decreasing when keys disagree with the measured order", () => {
    const rects = stacked({ a: 10, b: 10, c: 10 });
    const track = trackFromRects(["b", "a", "c"], (key) => rects.get(key), "y", 1);
    expect([0, 1, 2].map((i) => track.startOf(i))).toEqual([10, 10, 20]);
  });

  it("reads the horizontal axis", () => {
    const rects = new Map<string, Rect>([
      ["a", { x: 0, y: 0, width: 50, height: 10 }],
      ["b", { x: 50, y: 0, width: 70, height: 10 }],
    ]);
    const track = trackFromRects(["a", "b"], (key) => rects.get(key), "x", 1);
    expect(track.lanes).toBe(1);
    expect(track.indexAt(60)).toBe(1);
    expect(track.total).toBe(120);
  });

  it("detects lanes in a wrapped grid and fills them row-major", () => {
    const rects = new Map<string, Rect>();
    "abcde".split("").forEach((key, i) => {
      rects.set(key, { x: (i % 2) * 100, y: Math.floor(i / 2) * 40, width: 100, height: 40 });
    });
    const track = trackFromRects([..."abcde"], (key) => rects.get(key), "y", 1);
    expect(track.lanes).toBe(2);
    expect(track.indexAt(50)).toBe(2);
    expect(track.startOf(3)).toBe(40);
    expect(slotAt(track, 50, 0.75)).toBe(3);
    // The last row has one slot; the second lane clamps to it.
    expect(slotAt(track, 90, 0.9)).toBe(4);
  });

  it("is empty with no rects", () => {
    const track = trackFromRects(["a"], () => undefined, "y", 3);
    expect(track.count).toBe(0);
    expect(track.version).toBe(3);
    expect(track.indexAt(0)).toBe(-1);
  });
});

describe("emptyTrack and slotAt", () => {
  it("misses every lookup", () => {
    expect(emptyTrack.indexAt(10)).toBe(-1);
    expect(emptyTrack.indexOf("a")).toBe(-1);
    expect(() => emptyTrack.keyAt(0)).toThrow(RangeError);
    expect(slotAt(emptyTrack, 0, 0)).toBe(-1);
  });
});

describe("axis helpers and rect maths", () => {
  it("reads start and size per axis", () => {
    const rect = { x: 1, y: 2, width: 3, height: 4 };
    expect([axisStart(rect, "x"), axisStart(rect, "y"), axisSize(rect, "x"), axisSize(rect, "y")]).toEqual([1, 2, 3, 4]);
  });

  it("reports touching rects as not intersecting", () => {
    expect(intersection({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 })).toBeUndefined();
  });

  it("compares points and rects and tests half-open overlap", () => {
    expect(samePoint({ x: 3, y: 4 }, { x: 3, y: 4 })).toBe(true);
    expect(samePoint({ x: 3, y: 4 }, { x: 3, y: 5 })).toBe(false);
    expect(sameRect({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 3, height: 4 })).toBe(true);
    expect(sameRect({ x: 1, y: 2, width: 3, height: 4 }, { x: 1, y: 2, width: 4, height: 4 })).toBe(false);

    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsOverlap(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(rectsOverlap(a, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap(a, { x: 20, y: 0, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap(a, { x: 5, y: 5, width: 0, height: 10 })).toBe(false);
  });

  it("tests point-in-polygon with even-odd ray casting", () => {
    const concave = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 6, y: 10 },
      { x: 6, y: 4 },
      { x: 4, y: 4 },
      { x: 4, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(pointInPolygon({ x: 2, y: 5 }, concave)).toBe(true);
    expect(pointInPolygon({ x: 5, y: 7 }, concave)).toBe(false);
    expect(pointInPolygon({ x: 20, y: 5 }, concave)).toBe(false);
    expect(pointInPolygon({ x: 1, y: 1 }, [{ x: 0, y: 0 }, { x: 2, y: 2 }])).toBe(false);
  });

  it("clamps numbers into the given bounds", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(25, 0, 10)).toBe(10);
  });
});

describe("autoscrollVelocity", () => {
  const frame = { x: 0, y: 0, width: 400, height: 400 };
  const free = { up: true, down: true, left: true, right: true };
  const { threshold, maxSpeed } = defaultAutoscroll;

  it.each([
    ["centre", { x: 200, y: 200 }, { x: 0, y: 0 }],
    ["at the band edge", { x: 200, y: threshold }, { x: 0, y: 0 }],
    ["halfway into the top band", { x: 200, y: threshold / 2 }, { x: 0, y: -maxSpeed / 4 }],
    ["on the bottom edge", { x: 200, y: 400 }, { x: 0, y: maxSpeed }],
    ["past the bottom edge", { x: 200, y: 450 }, { x: 0, y: maxSpeed }],
    ["in the left band", { x: 0, y: 200 }, { x: -maxSpeed, y: 0 }],
    ["in a corner", { x: 400, y: 0 }, { x: maxSpeed, y: -maxSpeed }],
  ])("%s", (_name, pointer, expected) => {
    expect(autoscrollVelocity(pointer, frame, free)).toEqual(expected);
  });

  it("answers zero on an exhausted direction", () => {
    expect(autoscrollVelocity({ x: 200, y: 0 }, frame, { ...free, up: false })).toEqual({ x: 0, y: 0 });
    expect(autoscrollVelocity({ x: 400, y: 200 }, frame, { ...free, right: false })).toEqual({ x: 0, y: 0 });
  });

  it("follows a custom policy", () => {
    expect(autoscrollVelocity({ x: 200, y: 390 }, frame, free, { threshold: 20, maxSpeed: 100 })).toEqual({ x: 0, y: 25 });
  });

  it("answers zero for non-finite input and an empty frame", () => {
    expect(autoscrollVelocity({ x: Number.NaN, y: 0 }, frame, free)).toEqual({ x: 0, y: 0 });
    expect(autoscrollVelocity({ x: 0, y: 0 }, { x: 0, y: 0, width: 0, height: 0 }, free)).toEqual({ x: 0, y: 0 });
  });
});
