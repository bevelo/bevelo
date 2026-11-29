// The pure logic of the `progress` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import { gaugeClamp, gaugePercent } from "../foundation/gauge";

// A progress bar: one value over a range, or no value at all.
//
// "Indeterminate" is not a value: when no value is given there is nothing to
// announce, so aria-valuenow and the styling hooks disappear rather than
// defaulting to zero. Zero is a value and must render as one.
//
// @stable — follows semver.


// The gauge maths lives in the foundation (../foundation/gauge), so a progress
// bar, a meter and a host all report the same share and the same clamp. These
// two names stay importable from here because this component already exported
// them.
function numberOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** The share of the range a value covers, 0..100, rounded to two decimals. */
export function progressPercent(value: number, min: number, max: number): number {
  return gaugePercent(value, min, max);
}

/** Clamps a value into the range; a zero or negative span collapses to min. */
export function progressClamp(value: number, min: number, max: number): number {
  return gaugeClamp(value, min, max);
}

