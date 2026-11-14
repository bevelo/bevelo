import { describe, expect, it } from "vite-plus/test";
import { easeIn, easeOutCubic, linear } from "../src/easing";
import {
  framesFromEasing,
  framesFromSpring,
  sampleFrames,
  type Keyframe,
} from "../src/keyframes";
import { solveSpring, springEasing } from "../src/spring";

const linearFrames: readonly Keyframe[] = [
  { at: 0, value: 0 },
  { at: 1, value: 100 },
];

describe("sampleFrames", () => {
  it("interpolates linearly between two frames", () => {
    expect(sampleFrames(linearFrames, 0)).toBe(0);
    expect(sampleFrames(linearFrames, 0.25)).toBe(25);
    expect(sampleFrames(linearFrames, 0.5)).toBe(50);
    expect(sampleFrames(linearFrames, 1)).toBe(100);
  });

  it("uses the easing on the frame that starts the segment", () => {
    const frames: readonly Keyframe[] = [
      { at: 0, value: 0, easing: easeIn },
      { at: 0.5, value: 100, easing: linear },
      { at: 1, value: 200 },
    ];
    expect(sampleFrames(frames, 0.25)).toBe(0 + 100 * easeIn(0.5));
    expect(sampleFrames(frames, 0.75)).toBe(100 + 100 * linear(0.5));
  });

  it("returns a keyframe's value exactly when progress lands on it", () => {
    const frames: readonly Keyframe[] = [
      { at: 0, value: 10, easing: easeOutCubic },
      { at: 0.5, value: 90, easing: easeOutCubic },
      { at: 1, value: 20 },
    ];
    expect(sampleFrames(frames, 0.5)).toBe(90);
    expect(sampleFrames(frames, 1)).toBe(20);
  });

  it("holds the first value before the first frame, which is how a delay is expressed", () => {
    const frames: readonly Keyframe[] = [
      { at: 0.25, value: 7, easing: linear },
      { at: 1, value: 9 },
    ];
    expect(sampleFrames(frames, 0)).toBe(7);
    expect(sampleFrames(frames, 0.25)).toBe(7);
    expect(sampleFrames(frames, 0.625)).toBe(8);
  });

  it("clamps progress outside 0..1", () => {
    expect(sampleFrames(linearFrames, -4)).toBe(0);
    expect(sampleFrames(linearFrames, 4)).toBe(100);
  });

  it("rejects malformed lists and non-finite progress", () => {
    expect(() => sampleFrames([], 0.5)).toThrow(RangeError);
    expect(() => sampleFrames([{ at: 1, value: 0 }], 0.5)).toThrow(RangeError);
    expect(() =>
      sampleFrames(
        [
          { at: 0, value: 0 },
          { at: 0.8, value: 1 },
        ],
        0.5,
      ),
    ).toThrow(RangeError);
    expect(() =>
      sampleFrames(
        [
          { at: 0, value: 0 },
          { at: 0.5, value: 1 },
          { at: 0.5, value: 2 },
          { at: 1, value: 3 },
        ],
        0.75,
      ),
    ).toThrow(RangeError);
    expect(() =>
      sampleFrames(
        [
          { at: -0.1, value: 0 },
          { at: 1, value: 1 },
        ],
        0.5,
      ),
    ).toThrow(RangeError);
    expect(() =>
      sampleFrames(
        [
          { at: 0, value: 0 },
          { at: 1, value: Number.NaN },
        ],
        0.5,
      ),
    ).toThrow(RangeError);
    expect(() => sampleFrames(linearFrames, Number.NaN)).toThrow(RangeError);
    expect(() => sampleFrames(linearFrames, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("framesFromEasing", () => {
  it("is an exact representation, not a resampling", () => {
    const frames = framesFromEasing(easeOutCubic, 10, 30);
    expect(frames).toHaveLength(2);
    for (const progress of [0, 0.1, 0.37, 0.5, 0.82, 1]) {
      expect(sampleFrames(frames, progress)).toBeCloseTo(
        10 + 20 * easeOutCubic(progress),
        12,
      );
    }
  });

  it("rejects non-finite endpoints", () => {
    expect(() => framesFromEasing(linear, Number.NaN, 1)).toThrow(RangeError);
    expect(() => framesFromEasing(linear, 0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("framesFromSpring", () => {
  it("runs from 0 to 1 by default", () => {
    const frames = framesFromSpring();
    expect(frames[0]?.value).toBe(0);
    expect(frames[frames.length - 1]?.value).toBe(1);
    expect(frames[frames.length - 1]?.at).toBe(1);
    expect(sampleFrames(frames, 0)).toBe(0);
    expect(sampleFrames(frames, 1)).toBe(1);
  });

  it("samples the same motion as the spring", () => {
    const config = { stiffness: 170, damping: 12, mass: 1 };
    const frames = framesFromSpring({ ...config, from: 4, to: 10 });
    expect(sampleFrames(frames, 0)).toBe(4);
    expect(sampleFrames(frames, 1)).toBe(10);
    const easing = springEasing(config);
    for (const progress of [0.2, 0.5, 0.9]) {
      expect(sampleFrames(frames, progress)).toBeCloseTo(4 + 6 * easing(progress), 12);
    }
  });

  it("uses the spring's own settling time as its normalised duration", () => {
    const config = { stiffness: 100, damping: 20, mass: 1 };
    const frames = framesFromSpring(config);
    const solution = solveSpring({ ...config, from: 0, to: 1, velocity: 0 });
    const duration = solution.duration();
    expect(sampleFrames(frames, 0.5)).toBeCloseTo(solution.at(0.5 * duration), 9);
  });
});
