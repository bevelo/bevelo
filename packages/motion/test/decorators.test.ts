import { describe, expect, it } from "vite-plus/test";
import { delaySegment, repeatSegment } from "../src/pure/decorators";
import { tweenSegment } from "../src/pure/segment";
import type { Segment } from "../src/pure/types";

const inner: Segment = tweenSegment(
  { type: "tween", durationMs: 100, ease: (t) => t },
  { from: 0, to: 100, velocity: 0 },
);

describe("delaySegment", () => {
  it("holds the start value with zero velocity until the delay ends", () => {
    const delayed = delaySegment(inner, 50);
    expect(delayed.durationMs).toBe(150);
    expect(delayed.at(0)).toEqual({ value: 0, velocity: 0 });
    expect(delayed.at(25)).toEqual({ value: 0, velocity: 0 });
    expect(delayed.at(50).value).toBeCloseTo(0, 9);
    expect(delayed.at(100).value).toBeCloseTo(50, 9);
    expect(delayed.at(150).value).toBe(100);
    expect(delayed.done(149)).toBe(false);
    expect(delayed.done(150)).toBe(true);
  });
});

describe("repeatSegment", () => {
  it("loops the segment count extra times", () => {
    const repeated = repeatSegment(inner, { count: 2 });
    expect(repeated.durationMs).toBe(300);
    expect(repeated.at(0).value).toBe(0);
    expect(repeated.at(99).value).toBeCloseTo(99, 6);
    // A rep boundary belongs to the next rep: the value jumps back to the start.
    expect(repeated.at(100).value).toBe(0);
    expect(repeated.at(150).value).toBeCloseTo(50, 6);
    expect(repeated.at(200).value).toBe(0);
    expect(repeated.at(250).value).toBeCloseTo(50, 6);
    expect(repeated.at(300).value).toBe(100);
    expect(repeated.done(299)).toBe(false);
    expect(repeated.done(300)).toBe(true);
  });

  it("reverses on odd reps for repeatType reverse", () => {
    const reversed = repeatSegment(inner, { count: 1, type: "reverse" });
    expect(reversed.durationMs).toBe(200);
    expect(reversed.at(0).value).toBe(0);
    expect(reversed.at(100).value).toBe(100);
    // The backward rep travels 100 -> 0.
    expect(reversed.at(150).value).toBeCloseTo(50, 6);
    expect(reversed.at(199).value).toBeCloseTo(1, 6);
    expect(reversed.at(200).value).toBeCloseTo(0, 6);
  });

  it("holds the rep's end value during the gap", () => {
    const gapped = repeatSegment(inner, { count: 1, gapMs: 50 });
    expect(gapped.durationMs).toBe(250);
    // t=100..150 is the gap: holds 100 with zero velocity.
    expect(gapped.at(120)).toEqual({ value: 100, velocity: 0 });
    expect(gapped.at(150).value).toBeCloseTo(0, 6);
    expect(gapped.at(250).value).toBe(100);
  });

  it("never reports done for an infinite repeat", () => {
    const forever = repeatSegment(inner, { count: Number.POSITIVE_INFINITY });
    expect(forever.durationMs).toBe(Number.POSITIVE_INFINITY);
    expect(forever.done(1e9)).toBe(false);
    expect(forever.at(250).value).toBeCloseTo(50, 6);
  });
});
