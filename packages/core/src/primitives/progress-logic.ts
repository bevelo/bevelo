// A progress bar: one value over a range, or no value at all.
//
// "Indeterminate" is not a value: when no value is given there is nothing to
// announce, so aria-valuenow and the styling hooks disappear rather than
// defaulting to zero. Zero is a value and must render as one.
//
// Internal module: not a public subpath.

import { gaugeClamp, gaugePercent } from "../foundation/gauge";

// The gauge maths lives in the foundation (../foundation/gauge), so a progress
// bar, a meter and a host all report the same share and the same clamp. These
// two functions are the progress bar's names for it.

/** The share of the range a value covers, 0..100, rounded to two decimals. */
export function progressPercent(value: number, min: number, max: number): number {
  return gaugePercent(value, min, max);
}

/** Clamps a value into the range; a zero or negative span collapses to min. */
export function progressClamp(value: number, min: number, max: number): number {
  return gaugeClamp(value, min, max);
}

