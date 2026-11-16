import { describe, expect, it } from "vite-plus/test";
import {
  EXIF_ORIENTATIONS,
  exifOrientation,
  orientationSize,
  orientationSwapsAxes,
  orientationTransform,
} from "../../src/foundation/image";

describe("EXIF_ORIENTATIONS", () => {
  it("is the eight values in order", () => {
    expect(EXIF_ORIENTATIONS).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("exifOrientation", () => {
  it("keeps the eight real values", () => {
    for (const value of EXIF_ORIENTATIONS) {
      expect(exifOrientation(value)).toBe(value);
    }
  });

  it("reads anything else as upright, including a missing tag", () => {
    for (const value of [0, 9, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(exifOrientation(value)).toBe(1);
    }
    expect(exifOrientation(null)).toBe(1);
    expect(exifOrientation(undefined)).toBe(1);
  });
});

describe("orientationSwapsAxes", () => {
  it("is true for the four quarter turns", () => {
    expect(orientationSwapsAxes(1)).toBe(false);
    expect(orientationSwapsAxes(4)).toBe(false);
    expect(orientationSwapsAxes(5)).toBe(true);
    expect(orientationSwapsAxes(8)).toBe(true);
  });

  it("reads a broken value as upright", () => {
    expect(orientationSwapsAxes(0)).toBe(false);
    expect(orientationSwapsAxes(Number.NaN)).toBe(false);
  });
});

describe("orientationSize", () => {
  it("keeps the source's size for the upright orientations", () => {
    expect(orientationSize({ width: 100, height: 50 }, 1)).toEqual({ width: 100, height: 50 });
    expect(orientationSize({ width: 100, height: 50 }, 3)).toEqual({ width: 100, height: 50 });
  });

  it("swaps the axes for the quarter turns", () => {
    expect(orientationSize({ width: 100, height: 50 }, 6)).toEqual({ width: 50, height: 100 });
    expect(orientationSize({ width: 100, height: 50 }, 5)).toEqual({ width: 50, height: 100 });
  });
});

describe("orientationTransform", () => {
  it("is the table the eight values mean", () => {
    expect(orientationTransform(1)).toEqual({ rotation: 0, flipX: false, flipY: false });
    expect(orientationTransform(2)).toEqual({ rotation: 0, flipX: true, flipY: false });
    expect(orientationTransform(3)).toEqual({ rotation: 180, flipX: false, flipY: false });
    expect(orientationTransform(4)).toEqual({ rotation: 0, flipX: false, flipY: true });
    expect(orientationTransform(5)).toEqual({ rotation: 90, flipX: false, flipY: true });
    expect(orientationTransform(6)).toEqual({ rotation: 90, flipX: false, flipY: false });
    expect(orientationTransform(7)).toEqual({ rotation: 270, flipX: false, flipY: true });
    expect(orientationTransform(8)).toEqual({ rotation: 270, flipX: false, flipY: false });
  });

  it("gives an upright transform for a value that is not an orientation", () => {
    expect(orientationTransform(0)).toEqual(orientationTransform(1));
    expect(orientationTransform(Number.NaN)).toEqual(orientationTransform(1));
  });

  it("turns the same way the axes swap: the quarter turns have a rotation", () => {
    for (const value of EXIF_ORIENTATIONS) {
      const transform = orientationTransform(value);
      expect(transform.rotation === 90 || transform.rotation === 270).toBe(orientationSwapsAxes(value));
    }
  });
});
