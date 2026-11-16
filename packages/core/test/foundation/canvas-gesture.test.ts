import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_GESTURE_CONFIG,
  panCamera,
  pressPans,
  reduceKey,
  reducePinch,
  reduceWheel,
  wheelPan,
  wheelZoomScale,
  zoomToCapped,
} from "../../src/foundation/canvas/gesture";
import type { GestureConfig, WheelInput } from "../../src/foundation/canvas/gesture";
import { IDENTITY_CAMERA, screenToWorld } from "../../src/foundation/canvas/viewport";
import type { Camera } from "../../src/foundation/canvas/viewport";

const SURFACE = { width: 800, height: 600 };
const CONFIG: GestureConfig = { ...DEFAULT_GESTURE_CONFIG };

function wheel(overrides: Partial<WheelInput> = {}): WheelInput {
  return {
    deltaX: 0,
    deltaY: 100,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    x: 400,
    y: 300,
    ...overrides,
  };
}

describe("canvas gesture", () => {
  describe("rule 1 — a plain wheel pans, ctrl/⌘+wheel zooms", () => {
    it("pans by the delta in pixels", () => {
      const change = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: 40 }), SURFACE, CONFIG);
      expect(change.camera.offset).toEqual({ x: 0, y: 40 });
      expect(change.camera.scale).toBe(1);
      expect(change.claimed).toBe(true);
      expect(change.reason).toBe("wheel");
    });

    it("honours deltaMode: a line is 16 pixels, a page is the surface height", () => {
      expect(wheelPan(wheel({ deltaY: 3, deltaMode: 1 }), SURFACE)).toEqual({ x: 0, y: 48 });
      expect(wheelPan(wheel({ deltaY: 1, deltaMode: 2 }), SURFACE)).toEqual({ x: 0, y: 600 });
    });

    it("zooms when Ctrl is held and claims the event", () => {
      const change = reduceWheel(
        IDENTITY_CAMERA,
        wheel({ deltaY: -100, ctrlKey: true }),
        SURFACE,
        CONFIG,
      );
      expect(change.camera.scale).toBeGreaterThan(1);
      expect(change.claimed).toBe(true);
    });

    it("zooms when ⌘ is held, the same as Ctrl", () => {
      const withCtrl = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: -100, ctrlKey: true }), SURFACE, CONFIG);
      const withMeta = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: -100, metaKey: true }), SURFACE, CONFIG);
      expect(withMeta.camera.scale).toBeCloseTo(withCtrl.camera.scale, 10);
    });

    it("does not claim a wheel with no delta", () => {
      const change = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: 0, deltaX: 0 }), SURFACE, CONFIG);
      expect(change.claimed).toBe(false);
      expect(change.camera).toEqual(IDENTITY_CAMERA);
    });

    it("leaves the page alone when wheelPan is off", () => {
      const change = reduceWheel(
        IDENTITY_CAMERA,
        wheel({ deltaY: 100 }),
        SURFACE,
        { ...CONFIG, wheelPan: false },
      );
      expect(change.claimed).toBe(false);
      expect(change.camera).toEqual(IDENTITY_CAMERA);
    });

    it("never zooms from a wheel when wheelZoom is off", () => {
      const change = reduceWheel(
        IDENTITY_CAMERA,
        wheel({ deltaY: -100, ctrlKey: true }),
        SURFACE,
        { ...CONFIG, wheelZoom: false },
      );
      expect(change.camera.scale).toBe(1);
    });
  });

  describe("rule 2 — the point under the pointer stays under it", () => {
    const anchors = [
      { x: 0, y: 0 },
      { x: 400, y: 300 },
      { x: 799, y: 0 },
      { x: 120, y: 540 },
    ];

    for (const anchor of anchors) {
      it("holds the anchor at " + String(anchor.x) + "," + String(anchor.y), () => {
        const camera: Camera = { scale: 1.7, offset: { x: -130, y: 66 } };
        const before = screenToWorld(camera, anchor);
        const change = reduceWheel(
          camera,
          wheel({ deltaY: -240, ctrlKey: true, x: anchor.x, y: anchor.y }),
          SURFACE,
          CONFIG,
        );
        const after = screenToWorld(change.camera, anchor);
        expect(after.x).toBeCloseTo(before.x, 9);
        expect(after.y).toBeCloseTo(before.y, 9);
      });
    }

    it("an exponential wheel returns to its origin when reversed", () => {
      const once = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: -120, ctrlKey: true }), SURFACE, CONFIG);
      const back = reduceWheel(once.camera, wheel({ deltaY: 120, ctrlKey: true }), SURFACE, CONFIG);
      expect(back.camera.scale).toBeCloseTo(1, 10);
      expect(back.camera.offset.x).toBeCloseTo(0, 9);
      expect(back.camera.offset.y).toBeCloseTo(0, 9);
    });
  });

  describe("rule 3 — clamping the scale keeps the anchor", () => {
    it("holds the anchor when the zoom hits the maximum", () => {
      const camera: Camera = { scale: 3.9, offset: { x: 10, y: 20 } };
      const anchor = { x: 250, y: 180 };
      const before = screenToWorld(camera, anchor);
      const change = reduceWheel(
        camera,
        wheel({ deltaY: -600, ctrlKey: true, x: anchor.x, y: anchor.y }),
        SURFACE,
        CONFIG,
      );
      expect(change.camera.scale).toBe(CONFIG.maxScale);
      const after = screenToWorld(change.camera, anchor);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    });

    it("holds the anchor when the zoom hits the minimum", () => {
      const camera: Camera = { scale: 0.11, offset: { x: -5, y: 7 } };
      const anchor = { x: 90, y: 410 };
      const before = screenToWorld(camera, anchor);
      const change = reduceWheel(
        camera,
        wheel({ deltaY: 800, ctrlKey: true, x: anchor.x, y: anchor.y }),
        SURFACE,
        CONFIG,
      );
      expect(change.camera.scale).toBe(CONFIG.minScale);
      const after = screenToWorld(change.camera, anchor);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    });

    it("clamps a requested scale from either side", () => {
      expect(zoomToCapped(IDENTITY_CAMERA, 99, { x: 0, y: 0 }, CONFIG).scale).toBe(CONFIG.maxScale);
      expect(zoomToCapped(IDENTITY_CAMERA, 0.0001, { x: 0, y: 0 }, CONFIG).scale).toBe(CONFIG.minScale);
    });

    it("never produces a non-positive or non-finite scale", () => {
      for (const requested of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        const camera = zoomToCapped(IDENTITY_CAMERA, requested, { x: 10, y: 10 }, CONFIG);
        expect(camera.scale).toBeGreaterThan(0);
        expect(Number.isFinite(camera.scale)).toBe(true);
      }
    });
  });

  describe("rule 4 — a pinch zooms about the fingers and a lift does not jump", () => {
    const start = {
      first: { id: 1, x: 300, y: 300 },
      second: { id: 2, x: 500, y: 300 },
    };

    it("zooms about the midpoint", () => {
      const change = reducePinch(
        IDENTITY_CAMERA,
        { start },
        [
          { id: 1, x: 200, y: 300 },
          { id: 2, x: 600, y: 300 },
        ],
        CONFIG,
      );
      expect(change.phase).toBe("pinch");
      expect(change.claimed).toBe(true);
      expect(change.camera.scale).toBeCloseTo(2, 9);
      // The midpoint (400,300) is the anchor, so it maps to itself.
      const anchor = screenToWorld(change.camera, { x: 400, y: 300 });
      expect(anchor.x).toBeCloseTo(screenToWorld(IDENTITY_CAMERA, { x: 400, y: 300 }).x, 9);
    });

    it("reports a pan, not a jump, when one finger lifts", () => {
      const change = reducePinch(IDENTITY_CAMERA, { start }, [{ id: 1, x: 260, y: 300 }], CONFIG);
      expect(change.phase).toBe("pan");
      expect(change.claimed).toBe(false);
    });

    it("reports ended when both fingers are gone", () => {
      const change = reducePinch(IDENTITY_CAMERA, { start }, [], CONFIG);
      expect(change.phase).toBe("ended");
      expect(change.claimed).toBe(false);
    });

    it("clamps a pinch at the maximum without losing the anchor", () => {
      const change = reducePinch(
        { scale: 3.5, offset: { x: 0, y: 0 } },
        { start },
        [
          { id: 1, x: 0, y: 300 },
          { id: 2, x: 800, y: 300 },
        ],
        CONFIG,
      );
      expect(change.camera.scale).toBe(CONFIG.maxScale);
    });
  });

  describe("rule 5 — panning is opt-in per press", () => {
    it("pans on empty space with a primary press", () => {
      expect(pressPans("primary", false)).toBe(true);
    });

    it("does not pan when the press landed on an item", () => {
      expect(pressPans("primary", true)).toBe(false);
    });

    it("pans anywhere while space is held", () => {
      expect(pressPans("space", true)).toBe(true);
      expect(pressPans("space", false)).toBe(true);
    });

    it("never pans in none mode", () => {
      expect(pressPans("none", true)).toBe(false);
      expect(pressPans("none", false)).toBe(false);
    });
  });

  describe("rule 6 — keys zoom and pan, Shift is the fine step", () => {
    it("zooms in on + and out on -", () => {
      const inChange = reduceKey(IDENTITY_CAMERA, { key: "+", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(inChange.camera.scale).toBeCloseTo(CONFIG.keyboardStep, 9);
      expect(inChange.claimed).toBe(true);
      expect(inChange.announcement).toBe("Zoom 125%");

      const outChange = reduceKey(inChange.camera, { key: "-", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(outChange.camera.scale).toBeCloseTo(1, 9);
    });

    it("uses the fine step with Shift", () => {
      const change = reduceKey(IDENTITY_CAMERA, { key: "+", shiftKey: true, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(change.camera.scale).toBeCloseTo(CONFIG.keyboardFineStep, 9);
    });

    it("zooms about the surface centre", () => {
      const camera: Camera = { scale: 1, offset: { x: 0, y: 0 } };
      const change = reduceKey(camera, { key: "+", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      const before = screenToWorld(camera, { x: 400, y: 300 });
      const after = screenToWorld(change.camera, { x: 400, y: 300 });
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    });

    it("resets on Ctrl+0", () => {
      const camera: Camera = { scale: 2.5, offset: { x: -40, y: 90 } };
      const change = reduceKey(camera, { key: "0", shiftKey: false, ctrlKey: true, metaKey: false }, SURFACE, CONFIG);
      expect(change.reason).toBe("reset");
      expect(change.camera).toEqual({ scale: 1, offset: { x: 0, y: 0 } });
    });

    it("pans on arrows and halves the step with Shift", () => {
      const coarse = reduceKey(IDENTITY_CAMERA, { key: "ArrowRight", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(coarse.camera.offset.x).toBe(CONFIG.keyboardPanStep);
      const fine = reduceKey(IDENTITY_CAMERA, { key: "ArrowRight", shiftKey: true, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(fine.camera.offset.x).toBe(CONFIG.keyboardPanStep / 2);
    });

    it("claims nothing for a key it does not know", () => {
      const change = reduceKey(IDENTITY_CAMERA, { key: "a", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(change.claimed).toBe(false);
      expect(change.camera).toEqual(IDENTITY_CAMERA);
    });
  });

  describe("rule 7 — RTL mirrors the pan intent, not the scale", () => {
    it("flips the wheel's x delta", () => {
      expect(wheelPan(wheel({ deltaX: 30, deltaY: 0 }), SURFACE, true)).toEqual({ x: -30, y: 0 });
    });

    it("flips a pan but keeps the scale positive", () => {
      const camera = panCamera(IDENTITY_CAMERA, 40, 0, { ...CONFIG, mirrored: true });
      expect(camera.offset.x).toBe(-40);
      expect(camera.scale).toBeGreaterThan(0);
    });

    it("leaves a zoom unmirrored", () => {
      const rtl = reduceWheel(
        IDENTITY_CAMERA,
        wheel({ deltaY: -100, ctrlKey: true }),
        SURFACE,
        { ...CONFIG, mirrored: true },
      );
      const ltr = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: -100, ctrlKey: true }), SURFACE, CONFIG);
      expect(rtl.camera.scale).toBeCloseTo(ltr.camera.scale, 10);
    });
  });

  describe("rule 8 — every change says why, and only the right ones speak", () => {
    it("labels a wheel, a key, a pinch and a reset", () => {
      expect(reduceWheel(IDENTITY_CAMERA, wheel(), SURFACE, CONFIG).reason).toBe("wheel");
      expect(
        reduceKey(IDENTITY_CAMERA, { key: "+", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG).reason,
      ).toBe("zoom-key");
      expect(
        reduceKey(IDENTITY_CAMERA, { key: "0", shiftKey: false, ctrlKey: true, metaKey: false }, SURFACE, CONFIG).reason,
      ).toBe("reset");
    });

    it("never announces a wheel", () => {
      const change = reduceWheel(IDENTITY_CAMERA, wheel({ deltaY: -200, ctrlKey: true }), SURFACE, CONFIG);
      expect(change.announcement).toBeUndefined();
    });

    it("announces a keyboard zoom and a pinch in whole percent", () => {
      const key = reduceKey(IDENTITY_CAMERA, { key: "+", shiftKey: false, ctrlKey: false, metaKey: false }, SURFACE, CONFIG);
      expect(key.announcement).toBe("Zoom 125%");

      const pinch = reducePinch(
        IDENTITY_CAMERA,
        { start: { first: { id: 1, x: 300, y: 300 }, second: { id: 2, x: 500, y: 300 } } },
        [
          { id: 1, x: 200, y: 300 },
          { id: 2, x: 600, y: 300 },
        ],
        CONFIG,
      );
      expect(pinch.announcement).toBe("Zoom 200%");
    });

    it("treats an unusable wheel delta as no gesture", () => {
      const change = reduceWheel(
        IDENTITY_CAMERA,
        wheel({ deltaY: Number.NaN }),
        SURFACE,
        CONFIG,
      );
      expect(change.claimed).toBe(false);
      expect(change.camera).toEqual(IDENTITY_CAMERA);
    });

    it("keeps the scale usable through every wheel in a long burst", () => {
      let camera = IDENTITY_CAMERA;
      for (let i = 0; i < 500; i++) {
        camera = reduceWheel(
          camera,
          wheel({ deltaY: i % 2 === 0 ? -400 : 400, ctrlKey: true }),
          SURFACE,
          CONFIG,
        ).camera;
        expect(camera.scale).toBeGreaterThanOrEqual(CONFIG.minScale);
        expect(camera.scale).toBeLessThanOrEqual(CONFIG.maxScale);
      }
    });
  });

  describe("wheelZoomScale", () => {
    it("never leaves the configured range", () => {
      const config = { ...CONFIG, minScale: 0.5, maxScale: 2 };
      expect(wheelZoomScale(IDENTITY_CAMERA, wheel({ deltaY: -10000, ctrlKey: true }), config)).toBe(2);
      expect(wheelZoomScale(IDENTITY_CAMERA, wheel({ deltaY: 10000, ctrlKey: true }), config)).toBe(0.5);
    });
  });
});
