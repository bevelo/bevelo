/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";
import { createDragMotion } from "../src/live/drag-card";

describe("createDragMotion", () => {
  it("shapes the gap curve as a spring and scales timing by feel", () => {
    const playful = createDragMotion({ feel: "playful" });
    const snappy = createDragMotion({ feel: "snappy" });
    expect(playful.gapEasing.startsWith("linear(")).toBe(true);
    expect(snappy.gapDurationMs).toBeLessThan(playful.gapDurationMs);
    expect(playful.settleDurationMs).toBeGreaterThan(0);
  });

  it("lands at once under reduced motion and reports it once", async () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onLanded = vi.fn();
    const animator = createDragMotion().attach(element, { reducedMotion: () => true, onLanded });
    animator.pointer(0, 0, 0);
    animator.pointer(40, 0, 16);
    animator.update({ offset: { x: 40, y: 0 }, phase: "dragging", input: "pointer" });
    animator.update({ offset: { x: 120, y: 30 }, phase: "settling", input: "pointer" });
    animator.update({ offset: { x: 120, y: 30 }, phase: "settling", input: "pointer" });
    await Promise.resolve();
    expect(onLanded).toHaveBeenCalledTimes(1);
    animator.dispose();
    animator.dispose();
    animator.update({ offset: { x: 0, y: 0 }, phase: "settling", input: "pointer" });
    await Promise.resolve();
    expect(onLanded).toHaveBeenCalledTimes(1);
  });

  it("ignores pointer samples that cannot give a velocity", () => {
    const element = document.createElement("div");
    const animator = createDragMotion().attach(element);
    expect(() => {
      animator.pointer(Number.NaN, 0, 0);
      animator.pointer(10, 0, 5);
      animator.pointer(20, 0, 5);
      animator.pointer(30, 0, Number.POSITIVE_INFINITY);
    }).not.toThrow();
    animator.dispose();
  });
});
