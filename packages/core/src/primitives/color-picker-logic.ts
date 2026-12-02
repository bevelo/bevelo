// The pure logic of the `color-picker` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

import { clampNumber, roundNumber } from "../foundation/number";
import {
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
} from "../foundation/color";
import type { Hsv, Rgba } from "../foundation/color";
import type {} from "../description";

// A colour picker: a trigger that shows the current colour, and a panel with a
// saturation/brightness square, a hue slider, a hex field, presets and a preview.
//
// The colour maths lives in the foundation (../foundation/color): every format,
// conversion and the WCAG contrast functions are testable without a picker, and
// a host that only needs "is this readable" does not mount a component. What
// stays here is the input geometry — a point in this widget's square or hue
// strip — and the component itself. The component keeps the HSV alongside the
// hex because hue is not recoverable from a hex: dragging saturation to zero
// would otherwise make the hue slider jump to red.
//
// The panel is portalled and positioned by the positioning engine against the
// trigger, so a clipped ancestor cannot cut it off. It is a dialog even though
// it is not modal: it holds interactive controls, and a screen reader has to be
// told to stop reading the form underneath.
//
// Keys are the engine's keyboard contract: arrows adjust by one, Shift by ten,
// and the square maps Left/Right to saturation and Up/Down to brightness, which
// is the APG's two-axis reading of a 2-D control.


// The names the picker already published stay importable from here, so a host
// does not have to move an import when the maths moved, and the barrel keeps
// exporting them from the component it always did.
export { COLOR_FORMATS, formatColor, parseColor } from "../foundation/color";
export type { ColorFormat, Hsv, Rgba } from "../foundation/color";

/** The rgba behind a colour string; shorthand, alpha and any form parseColor
 * accepts are read, and an unusable string reads as black. */
export function hexToRgba(hex: string): Rgba {
  return hexToRgb(hex);
}

/** The HSV a hex string names. An unusable string reads as black. */
export function hexToHsv(hex: string): Hsv {
  return rgbToHsv(hexToRgb(hex));
}

/** The hex a HSV names, with an alpha pair only when the colour is not opaque. */
export function hsvToHex(hsv: Hsv): string {
  return rgbToHex(hsvToRgb(hsv));
}

/** The HSV a point in a 2-D square names: x is saturation, y is value upside
 * down, because the top of the square is full brightness. */
export function saturationValueFromPoint(
  point: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
): { s: number; v: number } {
  const s =
    rect.width <= 0 ? 0 : clampNumber((point.clientX - rect.left) / rect.width, 0, 1);
  const v =
    rect.height <= 0 ? 0 : clampNumber(1 - (point.clientY - rect.top) / rect.height, 0, 1);
  return { s: roundNumber(s, 2), v: roundNumber(v, 2) };
}

/** The hue a point on a horizontal hue strip names. */
export function hueFromPoint(
  point: { clientX: number },
  rect: { left: number; width: number },
): number {
  if (rect.width <= 0) {
    return 0;
  }
  const ratio = clampNumber((point.clientX - rect.left) / rect.width, 0, 1);
  return Math.round(ratio * 360);
}

// ---------------------------------------------------------------------------
// The screen picker
// ---------------------------------------------------------------------------

/** Whether this browser can read a pixel from the screen. */

/**
 * Opens the platform picker and resolves with the colour it read.
 *
 * Undefined when the API is missing: there is no promise to await, and a caller
 * that checked `hasEyeDropper()` first never reaches this. Synchronous so the
 * click handler can tell "no API" from "a pick that will settle later".
 */

/** A pipette, as an inline SVG so the core stays free of an icon dependency. */

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export type ColorPickerStates = "closed" | "open";

export interface ColorPickerEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
}



/** The rgb channels a composed picker offers as number inputs, in the order the
 * reference lists them, with the reader for each one's current value. */

