/**
 * Compatibility names over Bevelo's progress.
 */
import type { ProgressPartState } from "../progress";
import { progressPrimitive } from "@bevelo/core";
import type { PrimitiveProgressOptions, PrimitiveProgressState } from "@bevelo/core";

/** What `getValueLabel` receives after the value. */
export interface GaugeLabelDetails<Value extends number | null = number | null> {
  readonly formatted: string;
  readonly percent: number | Extract<Value, null>;
  readonly min: number;
  readonly max: number;
}

/** The number formatting a gauge accepts. */
export type NumberFormat = string | Intl.NumberFormatOptions;

export type ProgressStatus = "indeterminate" | "progressing" | "complete";
export type ProgressOptions = PrimitiveProgressOptions;
export type ProgressState = PrimitiveProgressState;
export type ProgressPrimitive = typeof progressPrimitive;
export type ProgressValueState = ProgressPartState;
