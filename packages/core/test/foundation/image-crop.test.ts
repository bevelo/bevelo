import { describe, expect, it } from "vite-plus/test";
import {
  coverScale,
  coverSize,
  cropSourceRect,
  zoomAtPointer,
  zoomRange,
} from "../../src/foundation/image";

describe("coverScale", () => {
  it("is the larger of the two ratios, so the smaller side overflows", () => {
    expect(coverScale({ width: 200, height: 100 }, { width: 100, height: 100 })).toBe(1);
    expect(coverScale({ width: 100, height: 100 }, { width: 200, height: 100 })).toBe(2);
    expect(coverScale({ width: 800, height: 600 }, { width: 400, height: 100 })).toBe(0.5);
  });

  it("is 0 when there is no picture to cover with", () => {
    expect(coverScale({ width: 0, height: 100 }, { width: 100, height: 100 })).toBe(0);
    expect(coverScale({ width: 100, height: 100 }, { width: 0, height: 100 })).toBe(0);
    expect(coverScale({ width: Number.NaN, height: 100 }, { width: 100, height: 100 })).toBe(0);
  });
});

describe("coverSize", () => {
  it("is the source drawn at the cover scale", () => {
    expect(coverSize({ width: 200, height: 100 }, { width: 100, height: 100 })).toEqual({
      width: 200,
      height: 100,
    });
    expect(coverSize({ width: 100, height: 50 }, { width: 200, height: 200 })).toEqual({
      width: 400,
      height: 200,
    });
  });

  it("is empty for an unusable source", () => {
    expect(coverSize({ width: 0, height: 0 }, { width: 100, height: 100 })).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe("zoomRange", () => {
  it("orders the caller's two ends", () => {
    expect(zoomRange(1, 4)).toEqual({ min: 1, max: 4 });
    expect(zoomRange(4, 1)).toEqual({ min: 1, max: 4 });
  });

  it("reads a broken end as 1, and then as no range at all", () => {
    expect(zoomRange(Number.NaN, 3)).toEqual({ min: 1, max: 3 });
    expect(zoomRange(0, Number.NaN)).toEqual({ min: 1, max: 1 });
    expect(zoomRange(-2, -3)).toEqual({ min: 1, max: 1 });
    expect(zoomRange(2, 2)).toEqual({ min: 2, max: 2 });
  });
});

describe("zoomAtPointer", () => {
  const base = {
    viewport: { width: 100, height: 100 },
    offset: { x: 0, y: 0 },
    zoom: 1,
    anchor: { x: 0, y: 0 },
  } as const;

  it("keeps the image point under the anchor where it was", () => {
    const zoomed = zoomAtPointer({ ...base, anchor: { x: 10, y: 5 }, nextZoom: 2 });
    expect(zoomed.zoom).toBe(2);
    // The point that was 10 pixels right of centre is still 10 right of it.
    expect(zoomed.offset).toEqual({ x: -10, y: -5 });
    expect(10 * zoomed.zoom + zoomed.offset.x).toBe(10);
  });

  it("clamps the pan so the image keeps covering the viewport", () => {
    const zoomed = zoomAtPointer({ ...base, anchor: { x: 40, y: 0 }, nextZoom: 2 });
    // Unclamped the offset would be -40; the pan may only reach 50 at zoom 2, and
    // this is inside it, so it is kept.
    expect(zoomed.offset).toEqual({ x: -40, y: 0 });
    const far = zoomAtPointer({ ...base, anchor: { x: 100, y: 0 }, nextZoom: 2 });
    expect(far.offset).toEqual({ x: -50, y: 0 });
  });

  it("keeps zooming out anchored and pins a zoom-out pan at zero", () => {
    const zoomed = zoomAtPointer({ ...base, zoom: 2, anchor: { x: 10, y: 0 }, nextZoom: 1 });
    expect(zoomed.zoom).toBe(1);
    expect(zoomed.offset).toEqual({ x: 0, y: 0 });
  });

  it("leaves the view alone for a next zoom it cannot use", () => {
    for (const nextZoom of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(zoomAtPointer({ ...base, anchor: { x: 10, y: 0 }, nextZoom })).toEqual({
        zoom: 1,
        offset: { x: 0, y: 0 },
      });
    }
  });

  it("reads a broken current zoom as 1 and a broken anchor as no move", () => {
    expect(zoomAtPointer({ ...base, zoom: 0, nextZoom: 2 }).zoom).toBe(2);
    expect(
      zoomAtPointer({ ...base, anchor: { x: Number.NaN, y: 0 }, nextZoom: 2 }),
    ).toEqual({ zoom: 2, offset: { x: 0, y: 0 } });
  });
});

describe("cropSourceRect", () => {
  it("reports the whole source for a full-viewport crop at zoom 1", () => {
    expect(
      cropSourceRect({
        source: { width: 1000, height: 1000 },
        viewport: { width: 100, height: 100 },
        crop: { x: 0, y: 0, width: 100, height: 100 },
        zoom: 1,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 0, y: 0, width: 1000, height: 1000 });
  });

  it("maps an aspect crop onto the source's own pixels", () => {
    // A 200x100 source covering a 100x50 viewport at zoom 1 is drawn 100x50; a
    // square crop centred in it covers the middle 100 pixels of the source.
    expect(
      cropSourceRect({
        source: { width: 200, height: 100 },
        viewport: { width: 100, height: 50 },
        crop: { x: 25, y: 0, width: 50, height: 50 },
        zoom: 1,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 50, y: 0, width: 100, height: 100 });
  });

  it("follows the zoom and the pan", () => {
    const zoomed = cropSourceRect({
      source: { width: 200, height: 100 },
      viewport: { width: 100, height: 50 },
      crop: { x: 0, y: 0, width: 100, height: 50 },
      zoom: 2,
      offset: { x: 0, y: 0 },
    });
    expect(zoomed).toEqual({ x: 50, y: 25, width: 100, height: 50 });
    const panned = cropSourceRect({
      source: { width: 200, height: 100 },
      viewport: { width: 100, height: 50 },
      crop: { x: 0, y: 0, width: 100, height: 50 },
      zoom: 2,
      offset: { x: -50, y: 0 },
    });
    expect(panned).toEqual({ x: 100, y: 25, width: 100, height: 50 });
  });

  it("clamps a crop to the pixels the image has", () => {
    expect(
      cropSourceRect({
        source: { width: 100, height: 100 },
        viewport: { width: 100, height: 100 },
        crop: { x: 0, y: 0, width: 100, height: 100 },
        zoom: 0.5,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 0, y: 0, width: 100, height: 100 });
  });

  it("reads a broken crop edge as the image's edge", () => {
    expect(
      cropSourceRect({
        source: { width: 200, height: 100 },
        viewport: { width: 100, height: 50 },
        crop: { x: Number.NaN, y: 25, width: 50, height: 50 },
        zoom: 1,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 0, y: 50, width: 100, height: 50 });
  });

  it("is an empty crop when there is no picture", () => {
    expect(
      cropSourceRect({
        source: { width: 0, height: 0 },
        viewport: { width: 100, height: 100 },
        crop: { x: 0, y: 0, width: 100, height: 100 },
        zoom: 1,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it("reads a broken zoom as 1", () => {
    expect(
      cropSourceRect({
        source: { width: 200, height: 100 },
        viewport: { width: 100, height: 50 },
        crop: { x: 25, y: 0, width: 50, height: 50 },
        zoom: Number.NaN,
        offset: { x: 0, y: 0 },
      }),
    ).toEqual({ x: 50, y: 0, width: 100, height: 100 });
  });
});