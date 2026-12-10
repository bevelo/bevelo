/** @stable */
// Colour maths for a React host: @bevelo/core's foundation module, re-exported
// from this package. Pure maths, so there is nothing for an adapter to add.
export {
  COLOR_FORMATS,
  colorDistance,
  convertColor,
  contrastRatio,
  formatColor,
  hexToRgb,
  hsvToRgb,
  isInGamut,
  mix,
  parseColor,
  relativeLuminance,
  rgbToHex,
  rgbToHsv,
  toGamut,
} from "@bevelo/core/foundation/color";
export type {
  Color,
  ColorFormat,
  ColorGamut,
  ColorSpace,
  Hsv,
  Rgba,
} from "@bevelo/core/foundation/color";
import { convertColor } from "@bevelo/core/foundation/color";
import type { Color, ColorFormat, ColorSpace } from "@bevelo/core/foundation/color";

export type ColorHueInterpolation =
  | "shorter"
  | "longer"
  | "increasing"
  | "decreasing";

export interface ColorMixOptions {
  readonly space?: ColorSpace | undefined;
  readonly hue?: ColorHueInterpolation | undefined;
}

export interface ColorFormatOptions {
  readonly format?: ColorFormat | undefined;
}

/** Mixes two colours in the given space, by a weight from 0 to 1. */
export function mixColor(
  first: Color,
  second: Color,
  amount = 0.5,
  options: ColorMixOptions = {},
): Color {
  const space = options.space ?? "oklch";
  const a = convertColor(first, space);
  const b = convertColor(second, space);
  const weight = Math.min(1, Math.max(0, amount));
  const mixChannel = (index: 0 | 1 | 2): number =>
    a.coords[index] + (b.coords[index] - a.coords[index]) * weight;
  const coords = [mixChannel(0), mixChannel(1), mixChannel(2)] as const;
  return { space, coords, alpha: a.alpha + (b.alpha - a.alpha) * weight };
}
