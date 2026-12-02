import { describe, expect, it } from "vite-plus/test";
import {
  center,
  clampPoint,
  distanceBetween,
  expandRect,
  intersection,
  intersectionArea,
  rectContains,
  translateRect,
} from "../src/pure/geometry";
import type { Rect } from "../src/pure/geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

describe("center", () => {
  it("is the midpoint of the rect", () => {
    expect(center(rect(10, 20, 100, 50))).toEqual({ x: 60, y: 45 });
  });

  it("collapses to the corner for a zero-size rect", () => {
    expect(center(rect(7, 9, 0, 0))).toEqual({ x: 7, y: 9 });
  });
});

describe("intersection", () => {
  it("returns the shared box for overlapping rects", () => {
    expect(intersection(rect(0, 0, 10, 10), rect(5, 5, 10, 10))).toEqual(rect(5, 5, 5, 5));
  });

  it("returns the inner rect when one contains the other", () => {
    expect(intersection(rect(0, 0, 100, 100), rect(10, 10, 20, 20))).toEqual(rect(10, 10, 20, 20));
  });

  it("is undefined when the rects are apart", () => {
    expect(intersection(rect(0, 0, 10, 10), rect(20, 0, 10, 10))).toBeUndefined();
  });

  it("is undefined when the rects only touch along an edge", () => {
    expect(intersection(rect(0, 0, 10, 10), rect(10, 0, 10, 10))).toBeUndefined();
  });

  it("is undefined for a NaN measurement", () => {
    expect(intersection(rect(Number.NaN, 0, 10, 10), rect(0, 0, 10, 10))).toBeUndefined();
  });

  it("handles coordinates far outside the viewport", () => {
    const far = intersection(rect(1e9, 1e9, 100, 100), rect(1e9 + 50, 1e9 + 50, 100, 100));
    expect(far).toEqual(rect(1e9 + 50, 1e9 + 50, 50, 50));
  });
});

describe("intersectionArea", () => {
  it("is the area of the shared box", () => {
    expect(intersectionArea(rect(0, 0, 10, 10), rect(5, 5, 10, 10))).toBe(25);
  });

  it("is 0 when the rects do not overlap", () => {
    expect(intersectionArea(rect(0, 0, 10, 10), rect(50, 50, 10, 10))).toBe(0);
  });
});

describe("distanceBetween", () => {
  it("measures centre to centre", () => {
    expect(distanceBetween(rect(0, 0, 10, 10), rect(20, 0, 10, 10))).toBe(20);
  });

  it("follows the 3-4-5 triangle", () => {
    expect(distanceBetween(rect(0, 0, 4, 4), rect(3, 4, 4, 4))).toBe(5);
  });
});

describe("rectContains", () => {
  const box = rect(10, 10, 100, 50);

  it("accepts a point inside", () => {
    expect(rectContains(box, { x: 50, y: 30 })).toBe(true);
  });

  it("accepts a point on an edge", () => {
    expect(rectContains(box, { x: 10, y: 10 })).toBe(true);
    expect(rectContains(box, { x: 110, y: 60 })).toBe(true);
  });

  it("rejects a point outside", () => {
    expect(rectContains(box, { x: 9, y: 30 })).toBe(false);
    expect(rectContains(box, { x: 50, y: 61 })).toBe(false);
  });

  it("normalises an inverted rect", () => {
    expect(rectContains(rect(100, 50, -90, -40), { x: 50, y: 30 })).toBe(true);
  });
});

describe("clampPoint", () => {
  const box = rect(0, 0, 100, 50);

  it("leaves a point inside alone", () => {
    expect(clampPoint({ x: 40, y: 20 }, box)).toEqual({ x: 40, y: 20 });
  });

  it("pulls a point in from every side", () => {
    expect(clampPoint({ x: -10, y: 20 }, box)).toEqual({ x: 0, y: 20 });
    expect(clampPoint({ x: 120, y: 20 }, box)).toEqual({ x: 100, y: 20 });
    expect(clampPoint({ x: 40, y: -5 }, box)).toEqual({ x: 40, y: 0 });
    expect(clampPoint({ x: 40, y: 80 }, box)).toEqual({ x: 40, y: 50 });
  });

  it("normalises an inverted rect", () => {
    expect(clampPoint({ x: 200, y: 0 }, rect(100, 50, -90, -40))).toEqual({ x: 100, y: 10 });
  });

  it("propagates NaN rather than throwing", () => {
    expect(Number.isNaN(clampPoint({ x: Number.NaN, y: 0 }, box).x)).toBe(true);
  });
});

describe("expandRect", () => {
  it("grows every side by the same amount", () => {
    expect(expandRect(rect(10, 10, 100, 50), 5)).toEqual(rect(5, 5, 110, 60));
  });

  it("shrinks for a negative amount", () => {
    expect(expandRect(rect(10, 10, 100, 50), -5)).toEqual(rect(15, 15, 90, 40));
  });
});

describe("translateRect", () => {
  it("moves the rect and keeps its size", () => {
    expect(translateRect(rect(10, 10, 100, 50), { x: -5, y: 20 })).toEqual(rect(5, 30, 100, 50));
  });

  it("does not mutate the input", () => {
    const input = rect(10, 10, 100, 50);
    translateRect(input, { x: 5, y: 5 });
    expect(input).toEqual(rect(10, 10, 100, 50));
  });
});
