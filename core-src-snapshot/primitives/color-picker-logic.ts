// The pure logic of the `color-picker` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { clampNumber, roundNumber } from "../foundation/number";
import {
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
} from "../foundation/color";
import type { Hsv, Rgba } from "../foundation/color";
import type { Child } from "../description";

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
//
// @stable — follows semver.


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

/** The shape of the platform `EyeDropper`, which TypeScript's DOM library does
 * not declare yet. Only `open` is used, and it is the whole API. */
interface EyeDropperConstructor {
  new (): { open: () => Promise<{ sRGBHex: string }> };
}

/** Whether this browser can read a pixel from the screen. */
function hasEyeDropper(): boolean {
  return typeof (globalThis as { EyeDropper?: unknown }).EyeDropper === "function";
}

/**
 * Opens the platform picker and resolves with the colour it read.
 *
 * Undefined when the API is missing: there is no promise to await, and a caller
 * that checked `hasEyeDropper()` first never reaches this. Synchronous so the
 * click handler can tell "no API" from "a pick that will settle later".
 */
function pickFromScreen(): Promise<string> | undefined {
  const Constructor = (globalThis as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  if (Constructor === undefined) {
    return undefined;
  }
  return new Constructor().open().then((result) => result.sRGBHex);
}

/** A pipette, as an inline SVG so the core stays free of an icon dependency. */
const eyeDropperIcon: Child = {
  tag: "svg",
  attrs: {
    "aria-hidden": "true",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    width: "16",
    height: "16",
    focusable: "false",
  },
  children: [
    { tag: "path", attrs: { d: "m2 22 1-1h3l9-9" } },
    { tag: "path", attrs: { d: "M3 21v-3l9-9" } },
    {
      tag: "path",
      attrs: {
        d: "m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z",
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export type ColorPickerStates = "closed" | "open";

export interface ColorPickerEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
}

type NoContext = Record<never, never>;

const SQUARE_STEP = 0.01;
const HUE_STEP = 1;
const LARGE_MULTIPLIER = 10;

/** The rgb channels a composed picker offers as number inputs, in the order the
 * reference lists them, with the reader for each one's current value. */
const CHANNEL_INPUTS = [
  ["red", "Red", (rgba: Rgba): number => rgba.r],
  ["green", "Green", (rgba: Rgba): number => rgba.g],
  ["blue", "Blue", (rgba: Rgba): number => rgba.b],
] as const;

