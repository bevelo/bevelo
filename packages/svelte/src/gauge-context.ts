// The context `Progress` and `Meter` give their compound parts: the handle, and
// the readout state the indicator and the value read.
//
// @stable — follows semver.

import { getContext, setContext } from "svelte";
import type { PrimitiveHandle } from "./headless.svelte.js";

/** What a progress bar's or meter's readout knows when the host renders it. */
export interface GaugePartState {
  /** The value the host passed; undefined while a progress bar is indeterminate. */
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  /** The share of the range, 0..100; undefined while indeterminate. */
  readonly percent: number | undefined;
  /** The value text: `valueText`, `format`/`getValueLabel`, or the rounded percentage. */
  readonly text: string;
  /** Progress only: where the bar stands. */
  readonly status?: "indeterminate" | "progress" | "complete";
}

interface GaugeScope {
  readonly handle: PrimitiveHandle;
  /** A getter, so a part's `$derived` re-reads it when the root's state moves. */
  readonly state: GaugePartState;
}

const KEY = Symbol("bevelo-gauge");

/** Called by a root with children: its parts find the scope through context. */
export function setGauge(scope: GaugeScope): void {
  setContext(KEY, scope);
}

/** The nearest root's scope, or an error naming the part that was misplaced. */
export function getGauge(part: string): GaugeScope {
  const scope = getContext<GaugeScope | undefined>(KEY);
  if (scope === undefined) {
    throw new Error(`${part} must be placed inside a Progress or Meter with children.`);
  }
  return scope;
}
