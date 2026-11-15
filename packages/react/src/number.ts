// Numbers for a React host: parse what a field holds, format what it shows, step
// by what its decimal places imply. The rules live in @ui-kit/core's foundation
// module, so reading a value and rendering it cannot disagree.
export {
  clampNumber,
  decimalsOf,
  formatNumber,
  parseNumber,
  percentOf,
  roundNumber,
  stepNumber,
} from "@ui-kit/core/foundation/number";
export type { FormatNumberOptions, ParseNumberOptions } from "@ui-kit/core/foundation/number";
