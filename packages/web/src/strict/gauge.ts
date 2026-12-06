// Internal gauge text formatting helper with bounded Intl.NumberFormat cache.

import { gaugeValueText } from "@bevelo/core/foundation/gauge";
import type { GaugeValueTextOptions } from "@bevelo/core/foundation/gauge";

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

/** Resolves gauge value text for `UiProgressElement` and `UiMeterElement`, caching `Intl.NumberFormat`. */
export function resolveElementGaugeText(
  value: number | undefined,
  options: {
    readonly min: number;
    readonly max: number;
    readonly valueText?: string | undefined;
  },
  host: HTMLElement | undefined,
): string | undefined {
  const custom = host as (HTMLElement & GaugeValueTextOptions) | undefined;
  const valueText = options.valueText === "" ? undefined : options.valueText;
  if (valueText !== undefined) return valueText;
  const format = custom?.format;
  const locale = custom?.locale;
  const getValueLabel = custom?.getValueLabel;
  if (value === undefined || (format === undefined && getValueLabel === undefined)) return undefined;
  const cachedFormat =
    typeof format === "function"
      ? format
      : (n: number) => cachedNumberFormat(locale, format).format(n);
  return gaugeValueText(value, {
    min: options.min,
    max: options.max,
    valueText,
    format: cachedFormat,
    locale,
    getValueLabel,
  });
}
