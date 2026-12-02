import { describe, expect, it } from "vite-plus/test";
import { computeAutoscroll } from "../src/pure/autoscroll";
import type { AutoscrollInput } from "../src/pure/autoscroll";

const viewport = { x: 0, y: 0, width: 800, height: 600 };

const input = (partial: Partial<AutoscrollInput> & Pick<AutoscrollInput, "pointer">): AutoscrollInput => ({
  viewport,
  now: 16,
  lastAt: 0,
  ...partial,
});

describe("computeAutoscroll", () => {
  it("does nothing in the middle of the viewport", () => {
    expect(computeAutoscroll(input({ pointer: { x: 400, y: 300 } }))).toBeUndefined();
  });

  it("does nothing exactly at the threshold", () => {
    expect(computeAutoscroll(input({ pointer: { x: 40, y: 300 } }))).toBeUndefined();
  });

  it("scrolls left near the left edge, accelerating with depth", () => {
    // intensity = (40 - 10) / 40 = 0.75, speed = 600 * 0.75^2 = 337.5 px/s,
    // displacement over 16 ms = 5.4 px.
    const step = computeAutoscroll(input({ pointer: { x: 10, y: 300 } }));
    expect(step?.x).toBeCloseTo(-5.4);
    expect(step?.y).toBe(0);
  });

  it("scrolls right near the right edge", () => {
    expect(computeAutoscroll(input({ pointer: { x: 790, y: 300 } }))?.x).toBeCloseTo(5.4);
  });

  it("scrolls on both axes at a corner", () => {
    const step = computeAutoscroll(input({ pointer: { x: 10, y: 590 } }));
    expect(step?.x).toBeCloseTo(-5.4);
    expect(step?.y).toBeCloseTo(5.4);
  });

  it("scrolls up and down for the vertical edges", () => {
    expect(computeAutoscroll(input({ pointer: { x: 400, y: 5 } }))?.y).toBeLessThan(0);
    expect(computeAutoscroll(input({ pointer: { x: 400, y: 595 } }))?.y).toBeGreaterThan(0);
  });

  it("runs at full speed when the pointer is outside the viewport", () => {
    // Below the viewport the depth is negative, so the intensity clamps to 1:
    // 600 px/s over 16 ms = 9.6 px.
    expect(computeAutoscroll(input({ pointer: { x: 400, y: 700 } }))?.y).toBeCloseTo(9.6);
  });

  it("returns undefined for a zero-size viewport", () => {
    expect(
      computeAutoscroll(input({ pointer: { x: 0, y: 0 }, viewport: { x: 0, y: 0, width: 0, height: 0 } })),
    ).toBeUndefined();
  });

  it("returns undefined when no time has passed", () => {
    expect(computeAutoscroll(input({ pointer: { x: 5, y: 300 }, lastAt: 16 }))).toBeUndefined();
    expect(computeAutoscroll(input({ pointer: { x: 5, y: 300 }, lastAt: 20 }))).toBeUndefined();
  });

  it("caps one tick so a suspended tab does not jump", () => {
    const longGap = computeAutoscroll(input({ pointer: { x: 0, y: 300 }, now: 5000 }));
    const capped = computeAutoscroll(input({ pointer: { x: 0, y: 300 }, now: 100 }));
    expect(longGap?.x).toBeCloseTo(capped?.x ?? Number.NaN);
    expect(longGap?.x).toBeCloseTo(-60);
  });

  it("returns undefined for a non-positive threshold or a non-finite pointer", () => {
    expect(computeAutoscroll(input({ pointer: { x: 5, y: 300 }, threshold: 0 }))).toBeUndefined();
    expect(computeAutoscroll(input({ pointer: { x: Number.NaN, y: 300 } }))).toBeUndefined();
  });

  it("honours custom threshold and maxSpeed", () => {
    // threshold 10, pointer 5 px from the edge: intensity 0.5, speed 100 * 0.25
    // = 25 px/s, 10 ms = 0.25 px.
    const step = computeAutoscroll(
      input({ pointer: { x: 5, y: 300 }, threshold: 10, maxSpeed: 100, now: 10 }),
    );
    expect(step?.x).toBeCloseTo(-0.25);
  });
});
