// Colour maths for a React host: @ui-kit/core's foundation module, re-exported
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
} from "@ui-kit/core/foundation/color";
export type { ColorFormat, Hsv, Rgba } from "@ui-kit/core/foundation/color";
