// Turning input into a camera: the wheel, a pinch, a drag and a keypress, each
// reduced to the one thing a canvas surface needs — the next `Camera`.
//
// `viewport.ts` answers where a point is on screen; this module answers what the
// user just asked the surface to show. The split matters: every function in
// `viewport.ts` is `(camera, point) → point` with no event in sight, which is
// what lets drawing code and tests use it with no DOM. This file is the only
// place in the canvas domain that reads an event, and even here the DOM half is
// one small function at the bottom — the reducer takes plain data.
//
// Eight rules, each of which is a test in `canvas-gesture.test.ts`:
//
// 1. A plain wheel pans; Ctrl or ⌘ with a wheel zooms. `deltaMode` is honoured
//    (line → 16 CSS pixels, page → the surface's height) because a host cannot
//    tell a trackpad from a mouse and the browser reports them differently.
// 2. A zoom keeps the point under the pointer under the pointer. The invariant
//    is `screenToWorld(before, p) === screenToWorld(after, p)`, and it is the
//    reason `zoomAt` exists rather than a scale assignment.
// 3. Clamping the scale must not move the anchor. Solving for the achievable
//    scale and correcting the pan is not the same as clamping a scale and
//    leaving the pan where the unclamped maths put it — the second version
//    drifts the world by up to a screenful at the ends of the range.
// 4. Pinching zooms about the fingers' midpoint and a pan is applied with it.
//    The maths is `direct-manipulation/pinch.ts`'s, called rather than
//    re-derived, so a lift that rebases the pan behaves the same here as in a
//    cropper.
// 5. Panning is opt-in per press: the caller says whether the press began on an
//    item, and the space bar is a pan modifier. Hit testing belongs to `hit.ts`
//    and the component passes its answer in.
// 6. Keys zoom and pan, with a fine step when Shift is held, and reduced motion
//    turns the easing into a single jump.
// 7. RTL mirrors the pan intent on x only. The camera never carries a negative
//    scale: a negative determinant breaks every rectangle helper in `hit.ts` and
//    `dirty.ts`, so the mirror lives in the input mapping.
// 8. Every change says why. `wheel`, `drag`, `pinch`, `zoom-key`, `reset`,
//    `imperative`. A wheel that fires sixty times a second must never speak, so
//    announcements are the keyboard and pinch paths' job.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { pinchGesture, pinchOf } from "../direct-manipulation/pinch";
import type { Contact, ContactPair } from "../direct-manipulation/pinch";
import type { Point } from "../direct-manipulation/geometry";
import { clampScale, screenToWorld, zoomAt } from "./viewport";
import type { Camera } from "./viewport";

/** Why the camera moved. A host shows this in diagnostics or a status line. */
export type CameraReason =
  | "wheel"
  | "drag"
  | "pinch"
  | "zoom-key"
  | "reset"
  | "imperative";

/** A wheel event, reduced to the numbers the reducer needs. */
export interface WheelInput {
  readonly deltaX: number;
  readonly deltaY: number;
  /** `0` pixels, `1` lines, `2` pages — the DOM's `WheelEvent.deltaMode`. */
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** The pointer's position in CSS pixels from the surface's corner. */
  readonly x: number;
  readonly y: number;
}

/** A key press, reduced. */
export interface KeyInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Which pointer-button pan is armed, decided by the caller's policy. */
export type PanMode = "none" | "primary" | "middle" | "space";

/** Limits and policy. Everything a host might legitimately want to differ. */
export interface GestureConfig {
  /** Never zoom out past this. */
  readonly minScale: number;
  /** Never zoom in past this. */
  readonly maxScale: number;
  /** Scale multiplier for one `+`/`-` press. */
  readonly keyboardStep: number;
  /** The multiplier when Shift is held. */
  readonly keyboardFineStep: number;
  /** Pan distance per arrow press, in CSS pixels. */
  readonly keyboardPanStep: number;
  /** Trackpad wheel deltas are small; a mouse wheel notch arrives as ~100. */
  readonly wheelZoomSensitivity: number;
  /** Whether wheel with Ctrl/⌘ zooms. Off means `preventDefault` never fires. */
  readonly wheelZoom: boolean;
  /** Whether a plain wheel pans. Off leaves the page's own scrolling alone. */
  readonly wheelPan: boolean;
  /** Mirrors the pan intent on x for a right-to-left surface. */
  readonly mirrored: boolean;
  /** What screen readers hear after a keyboard zoom or a pinch settles. */
  readonly announce?: (message: string) => void;
}

/** What the reducer needs to know about the surface for `deltaMode: 2`. */
export interface SurfaceSize {
  readonly width: number;
  readonly height: number;
}

/** One reduction: the next camera, why it moved, and whether the event was claimed. */
export interface CameraChange {
  readonly camera: Camera;
  readonly reason: CameraReason;
  /**
   * Whether the caller must `preventDefault`. A wheel that zooms must (the
   * browser would otherwise scroll the page); a wheel that pans must when the
   * surface is the scroller. A key that did nothing claims nothing.
   */
  readonly claimed: boolean;
  /** Set when a new zoom level should be spoken. */
  readonly announcement?: string;
}

/** The pinch state a caller keeps between frames. */
export interface PinchState {
  readonly start: ContactPair;
}

/**
 * The defaults a canvas surface wants. Zoom range is the one every drawing
 * tool converges on (10% to 400% — you can see the whole board or read a label);
 * the keyboard step is the familiar 1.25, and the fine step is half of it.
 */
export const DEFAULT_GESTURE_CONFIG: GestureConfig = {
  minScale: 0.1,
  maxScale: 4,
  keyboardStep: 1.25,
  keyboardFineStep: 1.1,
  keyboardPanStep: 80,
  wheelZoomSensitivity: 0.0015,
  wheelZoom: true,
  wheelPan: true,
  mirrored: false,
};

const LINE_HEIGHT = 16;

/**
 * The pan a wheel asks for, in CSS pixels.
 *
 * A trackpad reports pixels, a mouse wheel reports lines or pages, and a
 * horizontal-only trackpad gesture reports `deltaX` with `deltaY` at zero. The
 * RTL mirror is applied here rather than to the camera, so the camera stays a
 * plain positive-scale transform.
 */
export function wheelPan(input: WheelInput, surface: SurfaceSize, mirrored = false): Point {
  const unit =
    input.deltaMode === 1 ? LINE_HEIGHT : input.deltaMode === 2 ? surface.height : 1;
  const dx = Number.isFinite(input.deltaX) ? input.deltaX * unit : 0;
  const dy = Number.isFinite(input.deltaY) ? input.deltaY * unit : 0;
  return { x: mirrored ? -dx : dx, y: dy };
}

/** Whether this wheel is a zoom rather than a pan. */
export function isZoomWheel(input: WheelInput): boolean {
  return input.ctrlKey || input.metaKey;
}

/**
 * The scale a wheel asks for, clamped. Exponential rather than additive so a
 * fast flick and a slow roll compose the same way, and so zooming in then out by
 * the same gesture returns to where it started.
 */
export function wheelZoomScale(camera: Camera, input: WheelInput, config: GestureConfig): number {
  const delta = Number.isFinite(input.deltaY) ? input.deltaY : 0;
  const factor = Math.exp(-delta * config.wheelZoomSensitivity);
  return clampScale(camera.scale * factor, config.minScale, config.maxScale);
}

/**
 * A zoom that holds the anchor even when the scale was clamped.
 *
 * `zoomAt` alone is correct for an unclamped scale. When the requested scale is
 * outside the range, clamping first and then calling `zoomAt` is also correct —
 * the anchor is preserved for *whatever* scale it is given — so the rule this
 * function protects is subtler: the pan must be recomputed for the clamped
 * scale, not scaled by the unclamped ratio. It exists as its own name because
 * that mistake is invisible in the middle of the range and only shows at the
 * ends, which is exactly where a user spends a pinching gesture.
 */
export function zoomToCapped(camera: Camera, requested: number, anchor: Point, config: GestureConfig): Camera {
  const target = clampScale(requested, config.minScale, config.maxScale);
  return zoomAt(camera, target, anchor);
}

/** A pan of the camera by a screen distance, mirrored for RTL. */
export function panCamera(camera: Camera, dx: number, dy: number, config: GestureConfig): Camera {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return camera;
  }
  const mirror = config.mirrored ? -1 : 1;
  return {
    scale: camera.scale,
    offset: {
      x: camera.offset.x + dx * mirror,
      y: camera.offset.y + dy,
    },
  };
}

/** A percentage a host can put in an announcement, rounded to whole numbers. */
export function zoomPercent(camera: Camera): number {
  return Math.round(camera.scale * 100);
}

/**
 * The wheel reduced. Pans when it is a plain wheel, zooms about the pointer when
 * Ctrl/⌘ is held, and reports whether the caller must `preventDefault`.
 *
 * A wheel with both deltas at zero is not a gesture: it claims nothing and moves
 * nothing, which keeps a horizontal-only trackpad's vertical `0` from being read
 * as a leftward pan.
 */
export function reduceWheel(
  camera: Camera,
  input: WheelInput,
  surface: SurfaceSize,
  config: GestureConfig = DEFAULT_GESTURE_CONFIG,
): CameraChange {
  if (config.wheelZoom && isZoomWheel(input)) {
    const next = zoomToCapped(camera, wheelZoomScale(camera, input, config), { x: input.x, y: input.y }, config);
    return { camera: next, reason: "wheel", claimed: true };
  }
  if (!config.wheelPan) {
    return { camera, reason: "wheel", claimed: false };
  }
  const delta = wheelPan(input, surface, config.mirrored);
  if (delta.x === 0 && delta.y === 0) {
    return { camera, reason: "wheel", claimed: false };
  }
  return { camera: panByOffset(camera, delta), reason: "wheel", claimed: true };
}

/** `panCamera` for an already-mapped delta (the wheel maps its own units). */
function panByOffset(camera: Camera, delta: Point): Camera {
  return {
    scale: camera.scale,
    offset: { x: camera.offset.x + delta.x, y: camera.offset.y + delta.y },
  };
}

/**
 * One keyboard step. Returns `claimed: false` for a key that is not a camera
 * gesture, so the caller can let it through to whatever else wants it.
 */
export function reduceKey(
  camera: Camera,
  input: KeyInput,
  surface: SurfaceSize,
  config: GestureConfig = DEFAULT_GESTURE_CONFIG,
): CameraChange {
  const step = input.shiftKey ? config.keyboardFineStep : config.keyboardStep;
  const speak = (next: Camera): CameraChange => ({
    camera: next,
    reason: "zoom-key",
    claimed: true,
    announcement: "Zoom " + String(zoomPercent(next)) + "%",
  });

  if (input.key === "+" || input.key === "=") {
    const next = zoomToCapped(camera, camera.scale * step, centreOf(surface), config);
    return speak(next);
  }
  if (input.key === "-" || input.key === "_") {
    const next = zoomToCapped(camera, camera.scale / step, centreOf(surface), config);
    return speak(next);
  }
  if (input.key === "0" && (input.ctrlKey || input.metaKey)) {
    return {
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      reason: "reset",
      claimed: true,
      announcement: "Zoom 100%",
    };
  }
  const panStep = input.shiftKey ? config.keyboardPanStep / 2 : config.keyboardPanStep;
  const arrow =
    input.key === "ArrowLeft"
      ? { x: -panStep, y: 0 }
      : input.key === "ArrowRight"
        ? { x: panStep, y: 0 }
        : input.key === "ArrowUp"
          ? { x: 0, y: -panStep }
          : input.key === "ArrowDown"
            ? { x: 0, y: panStep }
            : undefined;
  if (arrow === undefined) {
    return { camera, reason: "zoom-key", claimed: false };
  }
  return { camera: panCamera(camera, arrow.x, arrow.y, config), reason: "zoom-key", claimed: true };
}

function centreOf(surface: SurfaceSize): Point {
  return { x: surface.width / 2, y: surface.height / 2 };
}

/**
 * One frame of a pinch. `state` is the start pair the caller captured when the
 * second finger landed; the result carries the camera and the reason the caller
 * needs to know it should not be applied as a pan.
 *
 * The gesture is read through `pinchGesture`, so a finger lifting mid-pinch
 * reports `pan` rather than a jump — the same rule the cropper follows, and the
 * reason this module does not re-derive the maths.
 */
export function reducePinch(
  camera: Camera,
  state: PinchState,
  contacts: readonly Contact[],
  config: GestureConfig = DEFAULT_GESTURE_CONFIG,
): CameraChange & { readonly phase: "pinch" | "pan" | "ended" } {
  const gesture = pinchGesture(state.start, contacts);
  if (gesture.kind === "ended") {
    return { camera, reason: "pinch", claimed: false, phase: "ended" };
  }
  if (gesture.kind === "pan") {
    // One finger left: pan from where that finger is now. Anchoring here is what
    // stops the half-of-the-lift jump the pinch maths would otherwise count.
    return { camera, reason: "pinch", claimed: false, phase: "pan" };
  }
  const pinch = pinchOf(state.start, gesture.pair);
  if (pinch === undefined) {
    return { camera, reason: "pinch", claimed: false, phase: "ended" };
  }
  const next = zoomToCapped(camera, camera.scale * pinch.scale, pinch.origin, config);
  const panned = panCamera(next, pinch.x, pinch.y, config);
  return {
    camera: panned,
    reason: "pinch",
    claimed: true,
    phase: "pinch",
    announcement: "Zoom " + String(zoomPercent(panned)) + "%",
  };
}

/**
 * Whether a press that began at `point` should pan.
 *
 * The caller owns hit testing, so this takes the answer rather than computing
 * it: `onItem` means the press landed on something the surface draws, and the
 * gesture belongs to that item (a drag of its own), not to the camera.
 */
export function pressPans(mode: PanMode, onItem: boolean): boolean {
  if (mode === "none") {
    return false;
  }
  return !onItem || mode === "space";
}

/**
 * The visible world rectangle, for a culling pass. Declared here rather than in
 * `viewport.ts` because it is the surface's own question ("what do I draw?") and
 * it is the caller's framebuffer size that answers it.
 */
export function cullRect(camera: Camera, surface: SurfaceSize) {
  const origin = screenToWorld(camera, { x: 0, y: 0 });
  return {
    x: origin.x,
    y: origin.y,
    width: surface.width / camera.scale,
    height: surface.height / camera.scale,
  };
}
