import { describe, expect, it } from "vite-plus/test";
import { createTimeline } from "../src/timeline";

// A ten-second rail, the shape a song scrubber has.
const tenSeconds = () => createTimeline({ durationMs: 10_000 });

describe("createTimeline", () => {
  it("starts unzoomed and unpanned", () => {
    const timeline = tenSeconds();
    expect(timeline.scale()).toBe(1);
    expect(timeline.offset()).toBeCloseTo(0);
    expect(timeline.xAt(0)).toBe(0);
    expect(timeline.xAt(10_000)).toBe(10_000);
  });

  it("accepts an initial zoom and pan, clamped like later updates", () => {
    const timeline = createTimeline({ durationMs: 10_000, zoom: 4, panMs: 2_000 });
    expect(timeline.scale()).toBe(4);
    expect(timeline.offset()).toBe(-8_000);
    expect(timeline.timeAt(0)).toBe(2_000);
    expect(timeline.timeAt(2_000)).toBe(2_500);

    // Outside the allowed ranges, so the constructor clamps rather than throwing.
    const clamped = createTimeline({ durationMs: 10_000, zoom: 0, panMs: 50_000 });
    expect(clamped.scale()).toBe(1);
    expect(clamped.timeAt(0)).toBe(10_000);
    const high = createTimeline({ durationMs: 10_000, zoom: 400 });
    expect(high.scale()).toBe(40);
    const negative = createTimeline({ durationMs: 10_000, panMs: -50 });
    expect(negative.timeAt(0)).toBe(0);
  });

  it("treats a non-finite initial zoom or pan as the minimum", () => {
    const timeline = createTimeline({ durationMs: 1_000, zoom: Number.NaN, panMs: Number.NaN });
    expect(timeline.scale()).toBe(1);
    expect(timeline.timeAt(0)).toBe(0);
  });

  it("rejects a negative or non-finite duration", () => {
    expect(() => createTimeline({ durationMs: -1 })).toThrow(RangeError);
    expect(() => createTimeline({ durationMs: Number.NaN })).toThrow(RangeError);
    expect(() => createTimeline({ durationMs: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    // Zero is a valid (empty) timeline.
    expect(createTimeline({ durationMs: 0 }).timeAt(100)).toBe(0);
  });

  it("maps distance to time through the zoom", () => {
    const timeline = createTimeline({ durationMs: 10_000, zoom: 10 });
    expect(timeline.xAt(0)).toBe(0);
    expect(timeline.xAt(1_000)).toBe(10_000);
    expect(timeline.timeAt(0)).toBe(0);
    expect(timeline.timeAt(100)).toBe(10);
    expect(timeline.timeAt(10_000)).toBe(1_000);
  });

  it("round-trips timeAt and xAt inside the track", () => {
    const timeline = createTimeline({ durationMs: 10_000, zoom: 3, panMs: 1_500 });
    for (const x of [0, 40, 120, 999]) {
      expect(timeline.xAt(timeline.timeAt(x))).toBeCloseTo(x);
    }
    for (const time of [0, 250, 1_500, 9_000]) {
      expect(timeline.timeAt(timeline.xAt(time))).toBeCloseTo(time);
    }
  });

  it("clamps scrubbed time at both ends of the duration", () => {
    const timeline = createTimeline({ durationMs: 1_000, zoom: 2 });
    expect(timeline.timeAt(-500)).toBe(0);
    expect(timeline.timeAt(10_000)).toBe(1_000);
    expect(timeline.timeAt(Number.NaN)).toBe(0);
  });

  it("leaves xAt linear and unclamped so off-screen marks can be placed", () => {
    const timeline = createTimeline({ durationMs: 1_000, zoom: 2, panMs: 250 });
    expect(timeline.xAt(-250)).toBe(-1_000);
    expect(timeline.xAt(1_250)).toBe(2_000);
  });

  it("pans and clamps the left edge into the duration", () => {
    const timeline = createTimeline({ durationMs: 1_000, zoom: 2 });
    timeline.panTo(400);
    expect(timeline.timeAt(0)).toBe(400);
    expect(timeline.offset()).toBe(-800);
    timeline.panTo(-100);
    expect(timeline.timeAt(0)).toBe(0);
    timeline.panTo(5_000);
    expect(timeline.timeAt(0)).toBe(1_000);
    timeline.panTo(Number.NaN);
    expect(timeline.timeAt(0)).toBe(0);
  });

  it("zooms around the anchor without moving the time under it", () => {
    const timeline = tenSeconds();
    timeline.panTo(1_000);
    // Time under x=200 at 1 px/ms is 1_200; it must stay there.
    timeline.zoomTo(5, 200);
    expect(timeline.scale()).toBe(5);
    expect(timeline.timeAt(200)).toBeCloseTo(1_200);
    // Left edge = the anchored time (1 200) minus 200px at 5 px/ms = 1 160.
    expect(timeline.timeAt(0)).toBeCloseTo(1_160);
    expect(timeline.offset()).toBeCloseTo(-1_160 * 5);
    // Anchoring at x=0 now keeps the left edge's time, which is 1 160.
    timeline.zoomTo(2, 0);
    expect(timeline.timeAt(0)).toBeCloseTo(1_160);
  });

  it("zooms around a moving anchor while pan stays inside the duration", () => {
    const timeline = createTimeline({ durationMs: 10_000, zoom: 1 });
    timeline.panTo(9_500);
    // Zooming in at the right edge would need a pan past the end; the clamp
    // keeps the viewport at the end of the track instead of off it.
    timeline.zoomTo(20, 800);
    expect(timeline.scale()).toBe(20);
    expect(timeline.timeAt(0)).toBe(10_000);
    timeline.zoomTo(1, 0);
    expect(timeline.scale()).toBe(1);
  });

  it("clamps zoom to the documented 1..40 range", () => {
    const timeline = tenSeconds();
    timeline.zoomTo(0.25, 0);
    expect(timeline.scale()).toBe(1);
    timeline.zoomTo(1_000, 0);
    expect(timeline.scale()).toBe(40);
    timeline.zoomTo(Number.NaN, 0);
    expect(timeline.scale()).toBe(1);
    timeline.zoomTo(10, Number.NaN);
    expect(timeline.scale()).toBe(10);
  });

  it("changes duration and re-clamps the pan into the new span", () => {
    const timeline = createTimeline({ durationMs: 10_000, zoom: 2 });
    timeline.panTo(8_000);
    timeline.setDuration(3_000);
    expect(timeline.timeAt(0)).toBe(3_000);
    expect(timeline.timeAt(10_000)).toBe(3_000);
    timeline.setDuration(9_000);
    expect(timeline.timeAt(0)).toBe(3_000);

    timeline.setDuration(-5);
    expect(timeline.timeAt(0)).toBe(0);
    // A broken duration is ignored rather than shrinking the timeline to nothing.
    timeline.setDuration(4_000);
    timeline.setDuration(Number.NaN);
    expect(timeline.timeAt(10_000)).toBe(4_000);
  });

  it("keeps working at zero duration", () => {
    const timeline = createTimeline({ durationMs: 0, zoom: 5 });
    timeline.panTo(1_000);
    timeline.zoomTo(10, 100);
    expect(timeline.timeAt(0)).toBe(0);
    expect(timeline.timeAt(1_000)).toBe(0);
    expect(timeline.xAt(0)).toBe(0);
  });
});
