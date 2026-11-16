import { describe, expect, it } from "vite-plus/test";
import {
  backingRectToCss,
  backingToCss,
  backingToWorld,
  cameraMatrix,
  canvasSizing,
  clampScale,
  cssRectToBacking,
  cssToBacking,
  fitToBounds,
  IDENTITY_CAMERA,
  panBy,
  screenRectToWorld,
  screenToWorld,
  visibleWorldRect,
  worldRectToScreen,
  worldToBacking,
  worldToScreen,
  zoomAt,
} from "../../src/foundation/canvas";

const camera = { scale: 2, offset: { x: 10, y: 20 } } as const;

describe("worldToScreen and screenToWorld", () => {
  it("maps a world point through the scale and then the offset", () => {
    expect(worldToScreen(camera, { x: 5, y: 5 })).toEqual({ x: 20, y: 30 });
    expect(worldToScreen(camera, { x: 0, y: 0 })).toEqual({ x: 10, y: 20 });
  });

  it("maps back exactly", () => {
    const world = { x: 12.5, y: -3.25 };
    expect(screenToWorld(camera, worldToScreen(camera, world))).toEqual(world);
  });

  it("is the identity camera at scale 1, offset 0", () => {
    expect(worldToScreen(IDENTITY_CAMERA, { x: 7, y: 9 })).toEqual({ x: 7, y: 9 });
    expect(screenToWorld(IDENTITY_CAMERA, { x: 7, y: 9 })).toEqual({ x: 7, y: 9 });
  });
});

describe("rect conversions", () => {
  it("scales a world box for the screen, keeping its origin", () => {
    expect(worldRectToScreen(camera, { x: 2, y: 3, width: 4, height: 5 })).toEqual({
      x: 14,
      y: 26,
      width: 8,
      height: 10,
    });
  });

  it("maps a screen box back to world units", () => {
    expect(screenRectToWorld(camera, { x: 14, y: 26, width: 8, height: 10 })).toEqual({
      x: 2,
      y: 3,
      width: 4,
      height: 5,
    });
  });
});

describe("panBy", () => {
  it("moves the offset and keeps the scale", () => {
    expect(panBy(camera, -5, 15)).toEqual({ scale: 2, offset: { x: 5, y: 35 } });
  });

  it("ignores a broken distance instead of moving the camera to NaN", () => {
    expect(panBy(camera, Number.NaN, 1)).toBe(camera);
    expect(panBy(camera, 1, Number.POSITIVE_INFINITY)).toBe(camera);
  });
});

describe("clampScale", () => {
  it("clamps into the range", () => {
    expect(clampScale(2, 0.5, 4)).toBe(2);
    expect(clampScale(0.1, 0.5, 4)).toBe(0.5);
    expect(clampScale(9, 0.5, 4)).toBe(4);
  });

  it("reads a reversed range as the pair it meant", () => {
    expect(clampScale(9, 4, 0.5)).toBe(4);
    expect(clampScale(0.1, 4, 0.5)).toBe(0.5);
  });

  it("reads a non-finite scale as the minimum", () => {
    expect(clampScale(Number.NaN, 0.5, 4)).toBe(0.5);
    expect(clampScale(Number.POSITIVE_INFINITY, 0.5, 4)).toBe(0.5);
  });
});

describe("zoomAt", () => {
  it("keeps the world point under the anchor where it was", () => {
    const anchor = { x: 100, y: 50 };
    const before = screenToWorld(IDENTITY_CAMERA, anchor);
    const zoomed = zoomAt(IDENTITY_CAMERA, 2, anchor);
    expect(zoomed.scale).toBe(2);
    expect(worldToScreen(zoomed, before)).toEqual(anchor);
    expect(zoomed.offset).toEqual({ x: -100, y: -50 });
  });

  it("keeps the anchored point still through a zoom out too", () => {
    const anchor = { x: 30, y: 70 };
    const before = screenToWorld(camera, anchor);
    const zoomed = zoomAt(camera, 0.5, anchor);
    const after = worldToScreen(zoomed, before);
    expect(after.x).toBeCloseTo(anchor.x, 10);
    expect(after.y).toBeCloseTo(anchor.y, 10);
  });

  it("leaves the camera alone for a scale it cannot use", () => {
    expect(zoomAt(camera, 0, { x: 1, y: 1 })).toBe(camera);
    expect(zoomAt(camera, -2, { x: 1, y: 1 })).toBe(camera);
    expect(zoomAt(camera, Number.NaN, { x: 1, y: 1 })).toBe(camera);
    expect(zoomAt(camera, 3, { x: Number.NaN, y: 0 })).toBe(camera);
  });

  it("is the same camera when the scale does not change", () => {
    expect(zoomAt(camera, 2, { x: 10, y: 10 })).toBe(camera);
  });
});

describe("fitToBounds", () => {
  it("shows a box whole, centred, and no closer than 1:1", () => {
    expect(fitToBounds({ x: 0, y: 0, width: 100, height: 100 }, { width: 200, height: 200 })).toEqual({
      scale: 1,
      offset: { x: 50, y: 50 },
    });
  });

  it("zooms out for a box larger than the surface", () => {
    expect(fitToBounds({ x: 0, y: 0, width: 1000, height: 1000 }, { width: 500, height: 500 })).toEqual({
      scale: 0.5,
      offset: { x: 0, y: 0 },
    });
  });

  it("applies padding, and allows zooming past 1:1 when a host asks", () => {
    const fitted = fitToBounds(
      { x: 0, y: 0, width: 100, height: 100 },
      { width: 200, height: 200 },
      { padding: 20, maxScale: 4 },
    );
    expect(fitted.scale).toBeCloseTo(1.6, 10);
    expect(fitted.offset).toEqual({ x: 20, y: 20 });
  });

  it("falls back to no padding when the padding leaves no room", () => {
    expect(
      fitToBounds({ x: 0, y: 0, width: 100, height: 100 }, { width: 100, height: 100 }, { padding: 60 })
        .scale,
    ).toBe(1);
  });

  it("clamps to the range a host allows", () => {
    expect(
      fitToBounds({ x: 0, y: 0, width: 1_000_000, height: 1 }, { width: 100, height: 100 }, { minScale: 0.1 })
        .scale,
    ).toBe(0.1);
    expect(
      fitToBounds({ x: 0, y: 0, width: 1, height: 1 }, { width: 1000, height: 1000 }, { maxScale: 0.5 })
        .scale,
    ).toBe(0.5);
  });

  it("treats a line or a point as one unit rather than dividing by zero", () => {
    const fitted = fitToBounds({ x: 10, y: 10, width: 0, height: 0 }, { width: 100, height: 100 });
    expect(fitted.scale).toBe(1);
    expect(fitted.offset).toEqual({ x: 39.5, y: 39.5 });
  });

  it("centres a box that starts away from the origin", () => {
    expect(fitToBounds({ x: 100, y: 100, width: 100, height: 100 }, { width: 100, height: 100 })).toEqual({
      scale: 1,
      offset: { x: -100, y: -100 },
    });
  });

  it("survives a collapsed surface and broken bounds", () => {
    const fitted = fitToBounds({ x: Number.NaN, y: Number.NaN, width: Number.NaN, height: Number.NaN }, {
      width: 0,
      height: 0,
    });
    expect(fitted.scale).toBe(0.1);
    expect(Number.isFinite(fitted.offset.x)).toBe(true);
  });
});

describe("visibleWorldRect", () => {
  it("is the part of the world the surface shows", () => {
    expect(visibleWorldRect(camera, { width: 100, height: 50 })).toEqual({
      x: -5,
      y: -10,
      width: 50,
      height: 25,
    });
  });

  it("reads an unusable scale as 1 and a collapsed surface as zero", () => {
    expect(visibleWorldRect({ scale: 0, offset: { x: 0, y: 0 } }, { width: 10, height: 10 })).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
    expect(visibleWorldRect(camera, { width: 0, height: 0 }).width).toBe(0);
  });
});

describe("backing-store mapping", () => {
  // 101 x 51 CSS at 1.5 is 152 x 77 device pixels: the two axes round
  // differently, which is why the mapping cannot use one ratio.
  const sizing = canvasSizing({ width: 101, height: 51 }, 1.5);

  it("maps per axis, using the ratio the backing store actually has", () => {
    expect(cssToBacking({ x: 101, y: 51 }, sizing)).toEqual({ x: 152, y: 77 });
    expect(backingToCss({ x: 152, y: 77 }, sizing).x).toBeCloseTo(101, 10);
    expect(backingToCss({ x: 152, y: 77 }, sizing).y).toBeCloseTo(51, 10);
  });

  it("maps boxes per axis too", () => {
    const backing = cssRectToBacking({ x: 10, y: 10, width: 50, height: 20 }, sizing);
    expect(backing.width).toBeCloseTo(50 * (152 / 101), 10);
    expect(backing.height).toBeCloseTo(20 * (77 / 51), 10);
    const css = backingRectToCss(backing, sizing);
    expect(css.x).toBeCloseTo(10, 10);
    expect(css.width).toBeCloseTo(50, 10);
  });

  it("answers zero for a mapping with no ratio", () => {
    const collapsed = canvasSizing({ width: 0, height: 0 }, 2);
    expect(backingToCss({ x: 10, y: 10 }, collapsed)).toEqual({ x: 0, y: 0 });
    expect(backingRectToCss({ x: 10, y: 10, width: 5, height: 5 }, collapsed)).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it("composes the camera and the backing ratio", () => {
    const point = { x: 5, y: 5 };
    const backing = worldToBacking(camera, point, sizing);
    expect(backing.x).toBeCloseTo(worldToScreen(camera, point).x * (152 / 101), 10);
    expect(backingToWorld(backing, camera, sizing).x).toBeCloseTo(point.x, 10);
    expect(backingToWorld(backing, camera, sizing).y).toBeCloseTo(point.y, 10);
  });

  it("produces the matrix a context draws with", () => {
    expect(cameraMatrix(IDENTITY_CAMERA, canvasSizing({ width: 100, height: 50 }, 2))).toEqual([
      2, 0, 0, 2, 0, 0,
    ]);
    expect(cameraMatrix({ scale: 1.5, offset: { x: 10, y: 20 } }, canvasSizing({ width: 100, height: 50 }, 2))).toEqual([
      3, 0, 0, 3, 20, 40,
    ]);
  });
});
