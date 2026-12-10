/**
 * Compatibility names over Bevelo's meter.
 */
import type { MeterPartState } from "../meter";
import { meterPrimitive } from "@bevelo/core";
import type { PrimitiveMeterOptions, PrimitiveMeterState } from "@bevelo/core";

/** What `getValueLabel` receives after the value. */
export interface GaugeLabelDetails<Value extends number | null = number | null> {
  readonly formatted: string;
  readonly percent: number | Extract<Value, null>;
  readonly min: number;
  readonly max: number;
}

/** The number formatting a gauge accepts. */
export type NumberFormat = string | Intl.NumberFormatOptions;

export type MeterOptions = PrimitiveMeterOptions;
export type MeterState = PrimitiveMeterState;
export type MeterPrimitive = typeof meterPrimitive;
export type MeterLabelDetails = GaugeLabelDetails<number>;
export type MeterValueState = MeterPartState;
