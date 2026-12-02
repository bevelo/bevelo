// Colour maths for a React host: @bevelo/core's foundation module, re-exported
// so the reference kit's import path keeps resolving. Pure maths, so there is
// nothing for an adapter to add.
export {
  COLOR_FORMATS,
  contrastRatio,
  formatColor,
  hexToRgb,
  hsvToRgb,
  mix,
  parseColor,
  relativeLuminance,
  rgbToHex,
  rgbToHsv,
} from "@bevelo/core/foundation/color";
export type { ColorFormat, Hsv, Rgba } from "@bevelo/core/foundation/color";
