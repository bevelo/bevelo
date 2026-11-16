import { describe, expect, it } from "vite-plus/test";
import {
  aspectRatio,
  clampOffset,
  clampZoom,
  computeCrop,
  dataUrlBytes,
  fitContain,
  maxOffset,
  scaleBy,
} from "../src/foundation/image";

describe("aspectRatio", () => {
  it("is width over height", () => {
    expect(aspectRatio(1920, 1080)).toBeCloseTo(16 / 9, 10);
    expect(aspectRatio(100, 100)).toBe(1);
    expect(aspectRatio(0, 100)).toBe(0);
  });

  it("is zero when the height cannot define a ratio", () => {
    expect(aspectRatio(100, 0)).toBe(0);
    expect(aspectRatio(100, -10)).toBe(0);
    expect(aspectRatio(-100, 10)).toBe(0);
    expect(aspectRatio(Number.NaN, 10)).toBe(0);
    expect(aspectRatio(100, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("scaleBy", () => {
  it("scales both axes and rounds to pixel precision", () => {
    expect(scaleBy(2, { width: 100, height: 50 })).toEqual({ width: 200, height: 100 });
    expect(scaleBy(0.5, { width: 101, height: 51 })).toEqual({ width: 50.5, height: 25.5 });
    expect(scaleBy(1 / 3, { width: 100, height: 100 })).toEqual({ width: 33.33, height: 33.33 });
  });

  it("treats an unusable factor or base as empty", () => {
    expect(scaleBy(-1, { width: 100, height: 100 })).toEqual({ width: 0, height: 0 });
    expect(scaleBy(Number.NaN, { width: 100, height: 100 })).toEqual({ width: 0, height: 0 });
    expect(scaleBy(2, { width: -1, height: 100 })).toEqual({ width: 0, height: 0 });
    expect(scaleBy(2, { width: 100, height: Number.NaN })).toEqual({ width: 0, height: 0 });
  });
});

describe("fitContain", () => {
  it("fits a wide source into a square frame by its width", () => {
    expect(fitContain({ width: 1920, height: 1080 }, { width: 100, height: 100 })).toEqual({
      width: 100,
      height: 56.25,
    });
  });

  it("fits a tall source by its height", () => {
    expect(fitContain({ width: 1080, height: 1920 }, { width: 100, height: 100 })).toEqual({
      width: 56.25,
      height: 100,
    });
  });

  it("scales up when the frame is larger", () => {
    expect(fitContain({ width: 100, height: 50 }, { width: 400, height: 400 })).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("keeps an equally shaped source at the frame's size", () => {
    expect(fitContain({ width: 200, height: 100 }, { width: 400, height: 200 })).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("is empty for a degenerate source or frame", () => {
    expect(fitContain({ width: 0, height: 100 }, { width: 100, height: 100 })).toEqual({
      width: 0,
      height: 0,
    });
    expect(fitContain({ width: 100, height: 100 }, { width: 0, height: 100 })).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe("clampZoom", () => {
  it("keeps the zoom inside the range, order-independent", () => {
    expect(clampZoom(2, 1, 4)).toBe(2);
    expect(clampZoom(0, 1, 4)).toBe(1);
    expect(clampZoom(5, 1, 4)).toBe(4);
    expect(clampZoom(0, 4, 1)).toBe(1);
    expect(clampZoom(9, 4, 1)).toBe(4);
  });

  it("treats a non-finite zoom as the minimum", () => {
    expect(clampZoom(Number.NaN, 1, 4)).toBe(1);
    expect(clampZoom(Number.POSITIVE_INFINITY, 1, 4)).toBe(1);
    expect(clampZoom(Number.NEGATIVE_INFINITY, 1, 4)).toBe(1);
  });
});

describe("maxOffset", () => {
  it("has nowhere to pan at zoom 1", () => {
    expect(maxOffset({ width: 100, height: 50 }, 1)).toEqual({ x: 0, y: 0 });
  });

  it("is half the overflow at any other zoom", () => {
    expect(maxOffset({ width: 100, height: 50 }, 2)).toEqual({ x: 50, y: 25 });
    expect(maxOffset({ width: 100, height: 50 }, 3)).toEqual({ x: 100, y: 50 });
  });

  it("never pans into the page at a zoom below 1", () => {
    expect(maxOffset({ width: 100, height: 50 }, 0.5)).toEqual({ x: 0, y: 0 });
  });
});

describe("clampOffset", () => {
  it("clamps each edge at the limit", () => {
    const viewport = { width: 100, height: 100 };
    expect(clampOffset({ x: 100, y: 100 }, viewport, 2)).toEqual({ x: 50, y: 50 });
    expect(clampOffset({ x: -100, y: -100 }, viewport, 2)).toEqual({ x: -50, y: -50 });
    expect(clampOffset({ x: 10, y: -10 }, viewport, 2)).toEqual({ x: 10, y: -10 });
  });

  it("rounds the result to two decimals", () => {
    expect(clampOffset({ x: 10.555, y: 0 }, { width: 100, height: 100 }, 2)).toEqual({
      x: 10.56,
      y: 0,
    });
  });

  it("pins the offset at zero when there is nowhere to pan", () => {
    const pinned = clampOffset({ x: 40, y: -40 }, { width: 100, height: 100 }, 1);
    // -0 is a legal zero; the clamp keeps the sign of the value it clamped.
    expect(pinned.x).toBe(0);
    expect(pinned.y).toBeCloseTo(0, 10);
  });
});

describe("computeCrop", () => {
  it("takes the whole viewport when no aspect is asked for", () => {
    expect(computeCrop({ viewport: { width: 100, height: 50 } })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
  });

  it("centres the largest rectangle of the aspect that fits", () => {
    expect(computeCrop({ viewport: { width: 100, height: 50 }, aspect: 1 })).toEqual({
      x: 25,
      y: 0,
      width: 50,
      height: 50,
    });
    expect(computeCrop({ viewport: { width: 100, height: 50 }, aspect: 2 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
    expect(computeCrop({ viewport: { width: 100, height: 50 }, aspect: 0.5 })).toEqual({
      x: 37.5,
      y: 0,
      width: 25,
      height: 50,
    });
  });

  it("ignores an aspect that cannot define a crop", () => {
    const viewport = { width: 100, height: 50 };
    expect(computeCrop({ viewport, aspect: 0 })).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(computeCrop({ viewport, aspect: Number.NaN })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
    expect(computeCrop({ viewport, aspect: -2 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 50,
    });
  });
});

describe("dataUrlBytes", () => {
  it("counts decoded base64 bytes, not characters", () => {
    expect(dataUrlBytes("data:image/png;base64,QQ==")).toBe(1);
    expect(dataUrlBytes("data:image/png;base64,aGVsbG8h")).toBe(6);
    expect(dataUrlBytes("data:image/png;base64,aGVsbG8")).toBe(5);
    expect(dataUrlBytes("data:image/png;base64,AAAA")).toBe(3);
    expect(dataUrlBytes("data:image/png;base64,AA==")).toBe(1);
    expect(dataUrlBytes("data:image/png;base64,")).toBe(0);
    expect(dataUrlBytes("data:image/png;base64,!!!!")).toBe(0);
    expect(dataUrlBytes("data:image/png;base64,aGVs\nbG8=")).toBe(5);
  });

  it("counts percent-encoded payloads as UTF-8 bytes", () => {
    expect(dataUrlBytes("data:text/plain,hello")).toBe(5);
    expect(dataUrlBytes("data:text/plain,hello%20world")).toBe(11);
    expect(dataUrlBytes("data:text/plain,%C3%A9")).toBe(2);
    expect(dataUrlBytes("data:text/plain,\u00e9")).toBe(2);
    expect(dataUrlBytes("data:,")).toBe(0);
  });

  it("counts the bytes of a raw UTF-8 payload, including a surrogate pair", () => {
    // Encoded: three bytes. Raw: the code point's own width. A pair: four bytes
    // across two UTF-16 units.
    expect(dataUrlBytes("data:text/plain,%E2%82%AC")).toBe(3);
    expect(dataUrlBytes("data:text/plain,\u20ac")).toBe(3);
    expect(dataUrlBytes("data:text/plain,\u{1f600}")).toBe(4);
    expect(dataUrlBytes("data:text/plain,a\u{1f600}b")).toBe(6);
    // An escaped percent that is not a byte stays one character.
    expect(dataUrlBytes("data:text/plain,100%")).toBe(4);
    expect(dataUrlBytes("data:text/plain,%zz")).toBe(3);
  });

  it("reports nothing for text that is not a data URL", () => {
    expect(dataUrlBytes("")).toBe(0);
    expect(dataUrlBytes("https://example.com/a.png")).toBe(0);
    expect(dataUrlBytes("data:image/png;base64")).toBe(0);
  });
});