import { describe, expect, it } from "vite-plus/test";
import {
  ASCII_RAMP,
  BAYER_4X4,
  glassInkIsDark,
  luminance,
  pointInTriangle,
  rippleDelay,
  rippleOffset,
} from "./helpers";

describe("pointInTriangle — the cascade safe zone", () => {
  // A right triangle: apex on the parent row's right edge, base along the submenu's
  // near edge. Wide enough that a diagonal path from row to panel stays inside.
  const tri = { ax: 100, ay: 50, bx: 300, by: 50, cx: 300, cy: 200 };

  it("accepts points inside, on the edges, and rejects the outside", () => {
    expect(pointInTriangle(200, 100, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)).toBe(true);
    expect(pointInTriangle(100, 50, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)).toBe(true);
    expect(pointInTriangle(400, 100, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)).toBe(false);
    expect(pointInTriangle(200, 300, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)).toBe(false);
    expect(pointInTriangle(50, 100, tri.ax, tri.ay, tri.bx, tri.by, tri.cx, tri.cy)).toBe(false);
  });

  it("does not care which way the triangle is wound", () => {
    const flipped = pointInTriangle(200, 100, tri.ax, tri.ay, tri.cx, tri.cy, tri.bx, tri.by);
    expect(flipped).toBe(true);
  });
});

describe("rippleOffset / rippleDelay — the drag wave", () => {
  it("decays geometrically at 0.7^n and staggers 24ms per step", () => {
    expect(rippleOffset(0, 8)).toBeCloseTo(8);
    expect(rippleOffset(1, 8)).toBeCloseTo(5.6);
    expect(rippleOffset(3, 8)).toBeCloseTo(8 * 0.343);
    expect(rippleDelay(0)).toBe(0);
    expect(rippleDelay(4)).toBe(96);
  });

  it("clamps negative indexes instead of amplifying them", () => {
    expect(rippleOffset(-2, 8)).toBe(8);
    expect(rippleDelay(-2)).toBe(0);
  });
});

describe("the media helpers", () => {
  it("keeps the Bayer matrix a permutation of 0..15", () => {
    expect(BAYER_4X4).toHaveLength(16);
    expect([...BAYER_4X4].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it("maps luminance into the ASCII ramp and reads Rec.601 luma", () => {
    expect(luminance(0, 0, 0)).toBe(0);
    expect(luminance(255, 255, 255)).toBeCloseTo(1);
    expect(ASCII_RAMP.length).toBeGreaterThan(8);
    expect(luminance(255, 0, 0)).toBeCloseTo(0.299);
  });

  it("drops outliers before averaging the glass backdrop", () => {
    // Mostly dark with two blown-out samples: the trimmed mean still reads dark.
    const samples = [0.05, 0.08, 0.1, 0.12, 0.1, 0.9, 0.95, 0.1, 0.11, 0.09, 0.1, 0.1, 0.1, 0.1, 0.1];
    expect(glassInkIsDark(samples, 5, 3)).toBe(false);
    const light = samples.map((v) => 1 - v);
    expect(glassInkIsDark(light, 5, 3)).toBe(true);
  });
});
