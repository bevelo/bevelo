// The pure logic of the `meter` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
//
// Internal module: not a public subpath.

import { gaugeClamp, gaugeRegions, gaugeState } from "../foundation/gauge";
import type { GaugeOptions, GaugeRegions, GaugeState } from "../foundation/gauge";

// A meter: a value over a range, measured against low/high/optimum thresholds.
//
// The state is computed from the rules the HTML spec gives for <meter>, because
// a meter that coloured itself "by feel" would disagree with every other meter
// on the platform. The rules, in the spec's order:
//
//   1. The low region is values below low, the high region above high, and the
//      middle region is everything between.
//   2. The optimum region is the low region when optimum < low, the high region
//      when optimum > high, and otherwise the middle region. The worst region
//      is the opposite: high, low, or both low and high.
//   3. A value in the optimum region is optimal; a value in the worst region is
//      critical; anything else is suboptimal.
//
// The defaults the spec does not require are the ones a range needs: low = min,
// high = max and optimum in the middle of them, which makes a plain meter
// optimal everywhere until a host supplies thresholds.


// The gauge maths lives in the foundation (../foundation/gauge): the HTML meter
// algorithm, the percent and the clamp are shared with progress and with any
// host that reports a value over a range. The names this component already
// exported stay importable from here, with their original signatures.

export type MeterState = GaugeState;

/** The normalised thresholds; also what a stylesheet may read. */
export type MeterRegions = GaugeRegions;

export type MeterOptions = GaugeOptions;

/** Normalises thresholds into [min, max] with low <= high. */
export function meterRegions(options: MeterOptions): MeterRegions {
  return gaugeRegions(options);
}

/** Clamps a value into the meter's range. */
export function meterClamp(value: number, regions: MeterRegions): number {
  return gaugeClamp(value, regions.min, regions.max);
}

/** The state the HTML spec assigns to a value in these regions. */
export function meterState(value: number, regions: MeterRegions): MeterState {
  return gaugeState({ value, ...regions });
}

