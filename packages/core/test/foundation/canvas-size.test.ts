import { describe, expect, it } from "vite-plus/test";
import {
  backingChanged,
  canvasSizing,
  isPaintable,
  MAX_BACKING_SIDE,
  sameSizing,
  usableDpr,
} from "../../src/foundation/canvas";

describe("usableDpr", () => {
  it("keeps a ratio a transform can use", () => {
    expect(usableDpr(1)).toBe(1);
    expect(usableDpr(2)).toBe(2);
    expect(usableDpr(1.5)).toBe(1.5);
    expect(usableDpr(3.25)).toBe(3.25);
  });

  it("reads a ratio no transform can use as 1", () => {
    expect(usableDpr(0)).toBe(1);
    expect(usableDpr(-2)).toBe(1);
    expect(usableDpr(Number.NaN)).toBe(1);
    expect(usableDpr(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe("canvasSizing", () => {
  it("multiplies the CSS size by the ratio for the backing store", () => {
    const sizing = canvasSizing({ width: 800, height: 600 }, 2);
    expect(sizing.css).toEqual({ width: 800, height: 600 });
    expect(sizing.dpr).toBe(2);
    expect(sizing.backing).toEqual({ width: 1600, height: 1200 });
    expect(sizing.scaleX).toBe(2);
    expect(sizing.scaleY).toBe(2);
  });

  it("rounds the backing store to whole device pixels and reports the ratio it drew at", () => {
    const sizing = canvasSizing({ width: 101, height: 51 }, 1.5);
    // 151.5 and 76.5 round up; the ratio a context must use is the rounded one.
    expect(sizing.backing).toEqual({ width: 152, height: 77 });
    expect(sizing.scaleX).toBe(152 / 101);
    expect(sizing.scaleY).toBe(77 / 51);
  });

  it("keeps one device pixel for a CSS box smaller than one", () => {
    const sizing = canvasSizing({ width: 0.4, height: 0.4 }, 1);
    expect(sizing.backing).toEqual({ width: 1, height: 1 });
    expect(sizing.scaleX).toBe(2.5);
  });

  it("has nothing to draw for a collapsed element, rather than one wasted pixel", () => {
    const sizing = canvasSizing({ width: 0, height: 120 }, 2);
    expect(sizing.backing).toEqual({ width: 0, height: 240 });
    expect(sizing.scaleX).toBe(0);
    expect(sizing.scaleY).toBe(2);
    expect(isPaintable(sizing)).toBe(false);
    expect(isPaintable(canvasSizing({ width: 1, height: 1 }, 1))).toBe(true);
  });

  it("reads an unusable CSS side as zero", () => {
    expect(canvasSizing({ width: Number.NaN, height: -5 }, 2).backing).toEqual({ width: 0, height: 0 });
    expect(canvasSizing({ width: Number.POSITIVE_INFINITY, height: 10 }, 2).css).toEqual({
      width: 0,
      height: 10,
    });
  });

  it("lowers the ratio uniformly when one side would exceed the limit", () => {
    const sizing = canvasSizing({ width: 10_000, height: 100 }, 3);
    expect(sizing.backing.width).toBe(MAX_BACKING_SIDE);
    expect(sizing.dpr).toBeCloseTo(MAX_BACKING_SIDE / 10_000, 10);
    // Both axes use the lowered ratio, so the picture keeps its shape.
    expect(sizing.backing.height).toBe(Math.round(100 * (MAX_BACKING_SIDE / 10_000)));
  });

  it("takes a host's own limit, and Infinity to opt out", () => {
    expect(canvasSizing({ width: 1000, height: 100 }, 4, { maxSide: 2000 }).dpr).toBe(2);
    expect(canvasSizing({ width: 1000, height: 100 }, 4, { maxSide: Number.POSITIVE_INFINITY }).dpr).toBe(4);
    // A broken or non-positive limit is a mistake; the safe default answers it.
    expect(canvasSizing({ width: 10_000, height: 100 }, 3, { maxSide: 0 }).backing.width).toBe(
      MAX_BACKING_SIDE,
    );
    expect(canvasSizing({ width: 10_000, height: 100 }, 3, { maxSide: Number.NaN }).backing.width).toBe(
      MAX_BACKING_SIDE,
    );
  });

  it("never raises the ratio to the cap", () => {
    expect(canvasSizing({ width: 10, height: 10 }, 1).dpr).toBe(1);
  });
});

describe("backingChanged", () => {
  it("ignores a CSS change that does not move a device pixel", () => {
    const before = canvasSizing({ width: 100.2, height: 50.2 }, 1);
    const after = canvasSizing({ width: 100.4, height: 50.4 }, 1);
    expect(after.backing).toEqual(before.backing);
    expect(backingChanged(before, after)).toBe(false);
    expect(sameSizing(before, after)).toBe(false);
  });

  it("reports a new backing store", () => {
    const before = canvasSizing({ width: 100, height: 50 }, 1);
    const after = canvasSizing({ width: 101, height: 50 }, 1);
    expect(backingChanged(before, after)).toBe(true);
    expect(sameSizing(before, after)).toBe(false);
  });
});

describe("sameSizing", () => {
  it("is true for the same model and false for a different ratio", () => {
    expect(sameSizing(canvasSizing({ width: 100, height: 50 }, 2), canvasSizing({ width: 100, height: 50 }, 2))).toBe(true);
    expect(sameSizing(canvasSizing({ width: 100, height: 50 }, 2), canvasSizing({ width: 100, height: 50 }, 1))).toBe(false);
  });
});