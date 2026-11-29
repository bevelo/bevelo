import { describe, expect, it } from "vite-plus/test";
import {
  cubicBezier,
  easeIn,
  easeInOut,
  easeInOutCubic,
  easeOut,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuint,
  linear,
  linearEasing,
  type Easing,
} from "../src/easing";

const named: Array<[string, Easing]> = [
  ["linear", linear],
  ["easeIn", easeIn],
  ["easeOut", easeOut],
  ["easeInOut", easeInOut],
  ["easeOutCubic", easeOutCubic],
  ["easeInOutCubic", easeInOutCubic],
  ["easeOutQuint", easeOutQuint],
  ["easeOutExpo", easeOutExpo],
];

const samples = Array.from({ length: 101 }, (_, index) => index / 100);

describe("named easings", () => {
  it.each(named)("%s starts at 0, ends at 1 and never leaves 0..1", (_name, easing) => {
    expect(easing(0)).toBe(0);
    expect(easing(1)).toBe(1);
    for (const sample of samples) {
      expect(easing(sample)).toBeGreaterThanOrEqual(0);
      expect(easing(sample)).toBeLessThanOrEqual(1);
    }
  });

  it.each(named)("%s is monotone", (_name, easing) => {
    let previous = easing(0);
    for (const sample of samples.slice(1)) {
      const value = easing(sample);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("has the expected acceleration at the midpoint", () => {
    expect(easeIn(0.5)).toBeLessThan(0.5);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 12);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 12);
    expect(easeOutCubic(0.25)).toBeCloseTo(1 - 0.75 ** 3, 12);
    expect(easeOutQuint(0.5)).toBeCloseTo(1 - 0.5 ** 5, 12);
    expect(easeOutExpo(1)).toBe(1);
    expect(easeOutExpo(0.5)).toBeCloseTo(1 - 2 ** -5, 12);
  });

  it("easeOutBack overshoots and then settles, which is why it is not monotone", () => {
    expect(easeOutBack(0)).toBe(0);
    expect(easeOutBack(1)).toBe(1);
    const peak = Math.max(...samples.map((sample) => easeOutBack(sample)));
    expect(peak).toBeGreaterThan(1.05);
  });
});

/** Independent reference: bisect x(t) directly, without Newton. */
function reference(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const xAt = (t: number): number =>
    3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3;
  let low = 0;
  let high = 1;
  for (let index = 0; index < 200; index += 1) {
    const mid = (low + high) / 2;
    if (xAt(mid) < x) low = mid;
    else high = mid;
  }
  const t = (low + high) / 2;
  return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3;
}

describe("cubicBezier", () => {
  it("is the identity for the linear control points", () => {
    const easing = cubicBezier(0, 0, 1, 1);
    expect(easing(0)).toBe(0);
    expect(easing(1)).toBe(1);
    for (const sample of samples.slice(1, -1)) {
      expect(easing(sample)).toBeCloseTo(sample, 6);
    }
  });

  it("is the identity when x and y control points match", () => {
    const easing = cubicBezier(0.5, 0.5, 0.5, 0.5);
    for (const sample of samples.slice(1, -1)) {
      expect(easing(sample)).toBeCloseTo(sample, 6);
    }
  });

  it("matches an independent solve of the CSS ease curve within 1e-6", () => {
    const easing = cubicBezier(0.25, 0.1, 0.25, 1);
    for (const sample of [0.05, 0.2, 0.37, 0.5, 0.75, 0.93]) {
      expect(easing(sample)).toBeCloseTo(reference(sample, 0.25, 0.1, 0.25, 1), 6);
    }
  });

  it("stays accurate on a near-vertical segment where Newton alone fails", () => {
    // x(t) = t^3, so y = 1 - (1 - cbrt(x))^3; the slope dy/dx explodes at 0.
    const easing = cubicBezier(0, 1, 0, 1);
    for (const sample of [0.001, 0.01, 0.1, 0.5, 0.9]) {
      const t = Math.cbrt(sample);
      expect(easing(sample)).toBeCloseTo(1 - (1 - t) ** 3, 6);
    }
  });

  it("clamps progress at the ends", () => {
    const easing = cubicBezier(0.3, -0.5, 0.7, 1.5);
    expect(easing(-2)).toBe(0);
    expect(easing(0)).toBe(0);
    expect(easing(1)).toBe(1);
    expect(easing(2)).toBe(1);
    expect(Math.max(...samples.map((sample) => easing(sample)))).toBeGreaterThan(1);
  });

  it("is monotone for x control points inside 0..1", () => {
    const easing = cubicBezier(0.9, 0.2, 0.1, 0.8);
    let previous = 0;
    for (const sample of samples) {
      const value = easing(sample);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("rejects x control points outside 0..1 and non-finite arguments", () => {
    expect(() => cubicBezier(-0.1, 0, 1, 1)).toThrow(RangeError);
    expect(() => cubicBezier(0, 0, 1.1, 1)).toThrow(RangeError);
    expect(() => cubicBezier(0, Number.NaN, 1, 1)).toThrow(RangeError);
    expect(() => cubicBezier(0, 0, 1, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("rejects non-finite progress instead of returning a plausible number", () => {
    const easing = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(() => easing(Number.NaN)).toThrow(RangeError);
    expect(() => easing(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("linearEasing", () => {
  it("interpolates evenly spaced stops and pins the endpoints", () => {
    const easing = linearEasing(0, 1, 0.25, 1);
    expect(easing(-1)).toBe(0);
    expect(easing(0)).toBe(0);
    expect(easing(0.25)).toBeCloseTo(0.75, 12);
    expect(easing(0.5)).toBeCloseTo(0.625, 12);
    expect(easing(0.75)).toBeCloseTo(0.4375, 12);
    expect(easing(1)).toBe(1);
    expect(easing(2)).toBe(1);
  });

  it("handles one stop as a constant curve", () => {
    const easing = linearEasing(0.4);
    expect(easing(0)).toBe(0.4);
    expect(easing(0.5)).toBe(0.4);
    expect(easing(1)).toBe(0.4);
  });

  it("rejects missing, non-finite stops and non-finite progress", () => {
    expect(() => linearEasing()).toThrow(RangeError);
    expect(() => linearEasing(0, Number.NaN)).toThrow(RangeError);
    expect(() => linearEasing(0, 1)(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
