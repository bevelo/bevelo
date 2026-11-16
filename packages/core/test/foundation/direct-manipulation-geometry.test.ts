import { describe, expect, it } from "vite-plus/test";
import {
  centreOf,
  insetRect,
  isFinitePoint,
  isFiniteRect,
  snapTo,
} from "../../src/foundation/direct-manipulation/geometry";

describe("centreOf", () => {
  it("finds the middle of a box", () => {
    expect(centreOf({ x: 0, y: 0, width: 100, height: 50 })).toEqual({ x: 50, y: 25 });
    expect(centreOf({ x: 10, y: 20, width: 100, height: 50 })).toEqual({ x: 60, y: 45 });
  });

  it("finds the origin of a box with no size", () => {
    expect(centreOf({ x: 5, y: 5, width: 0, height: 0 })).toEqual({ x: 5, y: 5 });
  });

  it("keeps a negative origin, because a surface can start above the fold", () => {
    expect(centreOf({ x: -100, y: -50, width: 100, height: 50 })).toEqual({ x: -50, y: -25 });
  });
});

describe("snapTo", () => {
  it("rounds to the nearest multiple", () => {
    expect(snapTo(0, 10)).toBe(0);
    expect(snapTo(4, 10)).toBe(0);
    expect(snapTo(5, 10)).toBe(10);
    expect(snapTo(-4, 10)).toBe(0);
    // A value exactly halfway rounds up, so -5 snaps forwards to 0, not back to
    // -10; the rule is deterministic and reads as "towards the larger line".
    expect(snapTo(-5, 10)).toBe(0);
    expect(snapTo(-6, 10)).toBe(-10);
    expect(snapTo(7, 4)).toBe(8);
  });

  it("leaves the value alone for a grid that cannot snap", () => {
    expect(snapTo(7, 0)).toBe(7);
    expect(snapTo(7, -10)).toBe(7);
    expect(snapTo(7, Number.NaN)).toBe(7);
    expect(snapTo(Number.NaN, 10)).toBe(Number.NaN);
    expect(snapTo(Number.POSITIVE_INFINITY, 10)).toBe(Number.POSITIVE_INFINITY);
  });

  it("snaps a huge value without overflowing into a different grid line", () => {
    expect(snapTo(1e12 + 3, 10)).toBe(1e12);
  });
});

describe("insetRect", () => {
  it("insets an area by an element's size", () => {
    expect(insetRect({ x: 0, y: 0, width: 100, height: 100 }, { width: 20, height: 30 })).toEqual({
      x: 0,
      y: 0,
      width: 80,
      height: 70,
    });
  });

  it("keeps the area's origin, because the inset is a range not a position", () => {
    expect(insetRect({ x: 10, y: 20, width: 100, height: 100 }, { width: 20, height: 30 })).toEqual({
      x: 10,
      y: 20,
      width: 80,
      height: 70,
    });
  });

  it("leaves an empty range for an element larger than the area", () => {
    expect(insetRect({ x: 0, y: 0, width: 50, height: 50 }, { width: 100, height: 100 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it("reads a negative size as no size rather than as a bigger area", () => {
    expect(insetRect({ x: 0, y: 0, width: 100, height: 100 }, { width: -20, height: 10 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 90,
    });
  });
});

describe("isFinitePoint and isFiniteRect", () => {
  it("accepts a usable point and refuses a broken one", () => {
    expect(isFinitePoint({ x: 0, y: 0 })).toBe(true);
    expect(isFinitePoint({ x: -1e9, y: 1e9 })).toBe(true);
    expect(isFinitePoint({ x: Number.NaN, y: 0 })).toBe(false);
    expect(isFinitePoint({ x: 0, y: Number.POSITIVE_INFINITY })).toBe(false);
  });

  it("accepts a box with no size but refuses a negative or broken one", () => {
    expect(isFiniteRect({ x: 0, y: 0, width: 0, height: 0 })).toBe(true);
    expect(isFiniteRect({ x: 0, y: 0, width: -1, height: 10 })).toBe(false);
    expect(isFiniteRect({ x: 0, y: 0, width: 10, height: Number.NaN })).toBe(false);
    expect(isFiniteRect({ x: Number.NaN, y: 0, width: 10, height: 10 })).toBe(false);
  });
});
