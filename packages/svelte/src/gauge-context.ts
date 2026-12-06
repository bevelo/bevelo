// The context `Progress` and `Meter` give their compound parts: the handle, and
// the readout state the indicator and the value read.
//
// @stable — follows semver.

import { gaugeValueText } from "@bevelo/core";
import type { GaugeValueTextOptions } from "@bevelo/core";
import { createRequiredScope } from "./headless.svelte.js";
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

const numberFormats = new Map<string, Intl.NumberFormat>();

function cachedNumberFormat(
  locale: string | undefined,
  format: Intl.NumberFormatOptions | undefined,
): Intl.NumberFormat {
  let key = locale ?? "";
  if (format !== undefined) {
    for (const k of Object.keys(format).sort()) {
      key += `|${k}:${String((format as Record<string, unknown>)[k])}`;
    }
  }
  let formatter = numberFormats.get(key);
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(locale, format);
    if (numberFormats.size >= 64) {
      const oldest = numberFormats.keys().next().value;
      if (oldest !== undefined) numberFormats.delete(oldest);
    }
    numberFormats.set(key, formatter);
  }
  return formatter;
}

/** Shared gauge text resolver with cached `Intl.NumberFormat` instances. */
export function resolveGaugeText(
  value: number | undefined,
  options: GaugeValueTextOptions,
): string | undefined {
  const { format, locale, getValueLabel } = options;
  if (options.valueText !== undefined) return options.valueText;
  if (value === undefined || (format === undefined && getValueLabel === undefined)) return undefined;
  const cachedFormat =
    typeof format === "function"
      ? format
      : (n: number) => cachedNumberFormat(locale, format).format(n);
  return gaugeValueText(value, { ...options, format: cachedFormat });
}

/** Called by a root with children: its parts find the scope through context. */
/** The nearest root's scope, or an error naming the part that was misplaced. */
export const [setGauge, getGauge] = createRequiredScope<GaugeScope>(
  "bevelo-gauge",
  (part) => `${part} must be placed inside a Progress or Meter with children.`,
);
