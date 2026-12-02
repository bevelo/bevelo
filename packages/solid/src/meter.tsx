// A meter — the Solid headless path.
//
// The primitive computes the clamped value, its share and the HTML meter state
// through core's gauge foundation; Solid owns the elements. One
// `<div role="meter">` with an optional visible label, a track and a bar inside
// it — no container around it (a meter sits beside the number it qualifies).
//
// With children the root renders only them, and `MeterLabel`, `MeterTrack`,
// `MeterIndicator` and `MeterValue` place the pieces.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { gaugeValueText, meterPrimitive } from "@bevelo/core";
import type { GaugeValueFormat, GaugeValueLabelDetails } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { createGaugeParts, GaugeProvider } from "./gauge-parts";
import type { GaugePartState } from "./gauge-parts";

export type MeterProps = {
  value?: number;
  min?: number;
  max?: number;
  /** Below this is the low region; defaults to min. */
  low?: number;
  /** Above this is the high region; defaults to max. */
  high?: number;
  /** The best value; defaults to the middle of low and high. */
  optimum?: number;
  label?: string;
  /** Human-readable value; ARIA gives it precedence over the number. */
  valueText?: string;
  /** Number formatting options or a formatter for the default value text. */
  format?: GaugeValueFormat;
  /** Locale for `format`'s number formatting. */
  locale?: string;
  /** The accessible and displayed value text, from the value and its details. */
  getValueLabel?: (value: number, details: GaugeValueLabelDetails) => string;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
  /** The parts, placed by the host; the root then renders only these. */
  children?: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** What `MeterValue`'s render function and the parts read. */
export type MeterPartState = GaugePartState;

export function Meter(props: MeterProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "value",
    "min",
    "max",
    "low",
    "high",
    "optimum",
    "label",
    "valueText",
    "format",
    "locale",
    "getValueLabel",
    "showLabel",
    "children",
  ]);
  const valueText = (): string | undefined =>
    gaugeValueText(options.value ?? options.min ?? 0, {
      min: options.min,
      max: options.max,
      valueText: options.valueText,
      format: options.format,
      locale: options.locale,
      getValueLabel: options.getValueLabel,
    });
  const handle = usePrimitive(meterPrimitive, () => {
    const text = valueText();
    return {
      ...(options.value === undefined ? {} : { value: options.value }),
      ...(options.min === undefined ? {} : { min: options.min }),
      ...(options.max === undefined ? {} : { max: options.max }),
      ...(options.low === undefined ? {} : { low: options.low }),
      ...(options.high === undefined ? {} : { high: options.high }),
      ...(options.optimum === undefined ? {} : { optimum: options.optimum }),
      ...(options.label === undefined ? {} : { label: options.label }),
      ...(text === undefined ? {} : { valueText: text }),
      ...(options.showLabel === undefined ? {} : { showLabel: options.showLabel }),
    };
  });
  const state = () =>
    handle.state() as { label?: string; valueText: string; min: number; max: number; percent: number };
  const partState = (): GaugePartState => {
    const current = state();
    return {
      value: options.value ?? current.min,
      min: current.min,
      max: current.max,
      percent: current.percent,
      text: current.valueText !== "" ? current.valueText : `${Math.round(current.percent)}%`,
    };
  };

  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });
  // usePart renders nothing while the primitive hides the part, so the optional
  // label needs no Show of its own.
  const labelPart = usePart(handle as never, "label", () => ({
    children: <>{state().label ?? "Meter"}</>,
  }));

  return (
    <GaugeProvider
      scope={{ handle: handle as never, state: partState }}
      host={() => element as Record<string, unknown>}
      content={() => {
        const children = options.children;
        return children !== undefined ? children : (
          <>
            {labelPart}
            {track}
          </>
        );
      }}
    />
  );
}

const parts = createGaugeParts("Meter");

/** The visible name inside a `Meter` with children; the primitive keeps it aria-hidden. */
export const MeterLabel = parts.Label;
/** The track inside a `Meter` with children. */
export const MeterTrack = parts.Track;
/** The bar, sized from the value's share. */
export const MeterIndicator = parts.Indicator;
/** The readout: the value text, or the render function's rendering of the part state. */
export const MeterValue = parts.Value;
