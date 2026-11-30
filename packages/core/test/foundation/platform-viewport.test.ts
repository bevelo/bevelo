import { describe, expect, it } from "vite-plus/test";
import {
  coveredBottom,
  isZoomed,
  onScreen,
  sameViewport,
  viewportMetrics,
  visibleRect,
} from "../../../dom/src/foundation/platform/viewport";
import type { ViewportMetrics } from "../../../dom/src/foundation/platform/index";

const desk: ViewportMetrics = viewportMetrics({
  layoutWidth: 1024,
  layoutHeight: 768,
  visualWidth: 1024,
  visualHeight: 768,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  pixelRatio: 2,
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
});

describe("viewportMetrics", () => {
  it("keeps a clean read as it is", () => {
    expect(desk).toEqual({
      layout: { width: 1024, height: 768 },
      visual: { width: 1024, height: 768 },
      offset: { x: 0, y: 0 },
      scale: 1,
      pixelRatio: 2,
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  });

  it("derives a visual viewport from the zoom when the window has none", () => {
    const zoomed = viewportMetrics({ layoutWidth: 400, layoutHeight: 800, scale: 2 });
    expect(zoomed.visual).toEqual({ width: 200, height: 400 });
    expect(zoomed.offset).toEqual({ x: 0, y: 0 });
  });

  it("answers a page with no viewport at all with zeros, not NaN", () => {
    const empty = viewportMetrics({});
    expect(empty.layout).toEqual({ width: 0, height: 0 });
    expect(empty.visual).toEqual({ width: 0, height: 0 });
    expect(empty.scale).toBe(1);
    expect(empty.pixelRatio).toBe(1);
  });

  it("refuses lengths it cannot draw in and ratios it cannot divide by", () => {
    const broken = viewportMetrics({
      layoutWidth: Number.NaN,
      layoutHeight: -1,
      visualWidth: 0,
      visualHeight: -0,
      scale: 0,
      pixelRatio: -2,
      safeArea: { top: Number.NaN, right: -4, bottom: 0, left: 0 },
    });
    expect(broken.layout).toEqual({ width: 0, height: 0 });
    expect(broken.scale).toBe(1);
    expect(broken.pixelRatio).toBe(1);
    expect(broken.safeArea).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("keeps a negative offset and a fractional safe area, because both are real", () => {
    const bounced = viewportMetrics({
      layoutWidth: 400,
      layoutHeight: 800,
      visualWidth: 400,
      visualHeight: 800,
      offsetY: -24.5,
      scale: 1,
      safeArea: { top: 47.5, bottom: 34, left: 0, right: 0 },
    });
    expect(bounced.offset.y).toBe(-24.5);
    expect(bounced.safeArea.top).toBe(47.5);
    expect(bounced.safeArea.bottom).toBe(34);
  });

  it("keeps a huge measurement instead of clamping it", () => {
    const huge = viewportMetrics({ layoutWidth: 1_000_000, layoutHeight: 250_000 });
    expect(huge.layout).toEqual({ width: 1_000_000, height: 250_000 });
  });
});

describe("visibleRect", () => {
  it("is the visual viewport in layout coordinates", () => {
    const panned = viewportMetrics({
      layoutWidth: 400,
      layoutHeight: 800,
      visualWidth: 400,
      visualHeight: 500,
      offsetY: 120,
    });
    expect(visibleRect(panned)).toEqual({ x: 0, y: 120, width: 400, height: 500 });
  });
});

describe("coveredBottom", () => {
  it("is the part of the page the user cannot see", () => {
    const keyboard = viewportMetrics({
      layoutWidth: 400,
      layoutHeight: 800,
      visualWidth: 400,
      visualHeight: 500,
    });
    expect(coveredBottom(keyboard)).toBe(300);
  });

  it("is 0 once the page has panned the covered part into view", () => {
    const panned = viewportMetrics({
      layoutWidth: 400,
      layoutHeight: 800,
      visualWidth: 400,
      visualHeight: 500,
      offsetY: 300,
    });
    expect(coveredBottom(panned)).toBe(0);
  });

  it("is 0 for a visual viewport larger than the layout one, never negative", () => {
    const oversized = viewportMetrics({
      layoutWidth: 400,
      layoutHeight: 500,
      visualWidth: 400,
      visualHeight: 900,
    });
    expect(coveredBottom(oversized)).toBe(0);
  });
});

describe("isZoomed", () => {
  it("is false at or near 1", () => {
    expect(isZoomed(desk)).toBe(false);
    expect(isZoomed(viewportMetrics({ scale: 1.005 }))).toBe(false);
  });

  it("is true in either direction", () => {
    expect(isZoomed(viewportMetrics({ scale: 1.5 }))).toBe(true);
    expect(isZoomed(viewportMetrics({ scale: 0.5 }))).toBe(true);
  });
});

describe("onScreen", () => {
  const metrics = viewportMetrics({
    layoutWidth: 400,
    layoutHeight: 800,
    visualWidth: 400,
    visualHeight: 400,
    offsetY: 200,
  });

  it("scores a fully visible rectangle 1", () => {
    expect(onScreen(metrics, { x: 0, y: 200, width: 100, height: 100 })).toEqual({
      visible: true,
      fraction: 1,
    });
  });

  it("scores half a rectangle half", () => {
    expect(onScreen(metrics, { x: 0, y: 550, width: 100, height: 100 })).toEqual({
      visible: true,
      fraction: 0.5,
    });
  });

  it("scores a rectangle outside the page 0", () => {
    expect(onScreen(metrics, { x: 0, y: 700, width: 100, height: 100 })).toEqual({
      visible: false,
      fraction: 0,
    });
  });

  it("treats a caret as visible when its point is on screen", () => {
    expect(onScreen(metrics, { x: 10, y: 300, width: 0, height: 0 })).toEqual({
      visible: true,
      fraction: 1,
    });
    expect(onScreen(metrics, { x: 10, y: 0, width: 0, height: 0 })).toEqual({
      visible: false,
      fraction: 0,
    });
  });

  it("counts a point on the far edge as on screen, which is where a caret lands", () => {
    expect(onScreen(metrics, { x: 400, y: 600, width: 0, height: 0 }).visible).toBe(true);
  });

  it("does not read a failed measurement as an element on screen", () => {
    expect(onScreen(metrics, { x: Number.NaN, y: 0, width: 10, height: 10 })).toEqual({
      visible: false,
      fraction: 0,
    });
  });

  it("never scores above 1", () => {
    const stretched = onScreen(metrics, { x: -10_000, y: -10_000, width: 20_000, height: 20_000 });
    expect(stretched.fraction).toBeLessThanOrEqual(1);
    expect(stretched.visible).toBe(true);
  });
});

describe("sameViewport", () => {
  it("calls a sub-pixel change the same viewport", () => {
    const nudged = viewportMetrics({ layoutWidth: 1024.4, layoutHeight: 768, pixelRatio: 2 });
    expect(sameViewport(desk, nudged)).toBe(true);
  });

  it("reports a visible change", () => {
    const wider = viewportMetrics({ layoutWidth: 1025, layoutHeight: 768, pixelRatio: 2 });
    expect(sameViewport(desk, wider)).toBe(false);
  });

  it("compares ratios far more tightly than lengths", () => {
    const sameScale = viewportMetrics({
      layoutWidth: 1024,
      layoutHeight: 768,
      visualWidth: 1024,
      visualHeight: 768,
      pixelRatio: 2,
      scale: 1.0005,
    });
    expect(sameViewport(desk, sameScale)).toBe(true);
    const zoomed = viewportMetrics({ layoutWidth: 1024, layoutHeight: 768, pixelRatio: 2, scale: 1.05 });
    expect(sameViewport(desk, zoomed)).toBe(false);
  });

  it("sees a safe-area change", () => {
    const notched = viewportMetrics({
      layoutWidth: 1024,
      layoutHeight: 768,
      pixelRatio: 2,
      safeArea: { top: 47, left: 0, right: 0, bottom: 0 },
    });
    expect(sameViewport(desk, notched)).toBe(false);
  });
});
