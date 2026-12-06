import { describe, expect, it } from "vite-plus/test";
import {
  clampCameraToBounds,
  fixedViewportGestureConfig,
  reduceKey,
  reducePinch,
  reduceWheel,
} from "../src/surface";

const SLIDE = { x: 0, y: 0, width: 1920, height: 1080 };
const SURFACE = { width: 960, height: 540 };

describe("fixed-viewport bounded camera", () => {
  it("clamps zoom to fit-scale minimum and centers slide inside padded viewport", () => {
    const fitted = clampCameraToBounds(
      { scale: 0.1, offset: { x: 500, y: 500 } },
      SLIDE,
      SURFACE,
      { padding: 20 },
    );
    expect(fitted.scale).toBeCloseTo(Math.min((960 - 40) / 1920, (540 - 40) / 1080), 4);
    expect(fitted.offset.x).toBeCloseTo(SURFACE.width / 2 - (SLIDE.width / 2) * fitted.scale, 2);
    expect(fitted.offset.y).toBeCloseTo(SURFACE.height / 2 - (SLIDE.height / 2) * fitted.scale, 2);
  });

  it("clamps panning edges when zoomed in past viewport size", () => {
    const zoomed = clampCameraToBounds(
      { scale: 1, offset: { x: 5000, y: -5000 } },
      SLIDE,
      SURFACE,
      { padding: 0 },
    );
    expect(zoomed.scale).toBe(1);
    expect(zoomed.offset.x).toBe(0);
    expect(zoomed.offset.y).toBe(SURFACE.height - SLIDE.height);
  });

  it("enforces fixedViewport bounds across reduceWheel, reduceKey, and reducePinch", () => {
    const config = fixedViewportGestureConfig(SLIDE, { boundsPadding: 0, maxScale: 3 });

    // Ctrl+0 resets to fit-to-slide instead of unconditional 100% world origin.
    const reset = reduceKey(
      { scale: 2, offset: { x: -400, y: -200 } },
      { key: "0", ctrlKey: true, metaKey: false, shiftKey: false },
      SURFACE,
      config,
    );
    expect(reset.claimed).toBe(true);
    expect(reset.camera.scale).toBeCloseTo(0.5, 4);
    expect(reset.camera.offset).toEqual({ x: 0, y: 0 });
    expect(reset.announcement).toBe("Zoom 50%");

    // Plain wheel at fitted bounds cannot pan infinitely away and releases wheel claim.
    const wheel = reduceWheel(
      reset.camera,
      { deltaX: 120, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, x: 400, y: 300 },
      SURFACE,
      config,
    );
    expect(wheel.claimed).toBe(false);
    expect(wheel.camera).toEqual(reset.camera);

    // Zoomed arrow key pan stops at slide boundary.
    const arrow = reduceKey(
      { scale: 1, offset: { x: 0, y: 0 } },
      { key: "ArrowRight", ctrlKey: false, metaKey: false, shiftKey: false },
      SURFACE,
      config,
    );
    expect(arrow.claimed).toBe(false);
    expect(arrow.camera).toEqual({ scale: 1, offset: { x: 0, y: 0 } });

    // Pinch clamp prevents zooming below fit scale when surface is supplied.
    const pinch = reducePinch(
      reset.camera,
      { kind: "pinch", pinch: { scale: 0.2, origin: { x: 480, y: 270 }, x: 300, y: 300 } },
      config,
      SURFACE,
    );
    expect(pinch.camera.scale).toBeCloseTo(0.5, 4);
    expect(pinch.camera.offset).toEqual({ x: 0, y: 0 });
  });
});
