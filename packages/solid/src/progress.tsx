// A progress bar — the Solid headless path.
//
// The primitive computes the clamp, the share and the indeterminate decision
// through core's gauge foundation; Solid owns the elements. One
// `<div role="progressbar">` with an optional visible label, a track with a bar
// inside it and an optional value readout — no container around it (a progress
// bar lives in compact rows).
//
// With children the root renders only them, and `ProgressLabel`,
// `ProgressTrack`, `ProgressIndicator` and `ProgressValue` place the pieces.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { gaugeValueText, progressPrimitive } from "@bevelo/core";
import type { GaugeValueFormat, GaugeValueLabelDetails } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { createGaugeParts, GaugeProvider } from "./gauge-parts";
import type { GaugePartState } from "./gauge-parts";

export type ProgressProps = {
  /** The current value; omit for an indeterminate bar. */
  value?: number;
  min?: number;
  max?: number;
  /** Accessible name. */
  label?: string;
  /** Human-readable value, preferred by assistive technology over the number. */
  valueText?: string;
  /** Number formatting options or a formatter for the default value text. */
  format?: GaugeValueFormat;
  /** Locale for `format`'s number formatting. */
  locale?: string;
  /** The accessible and displayed value text, from the value and its details. */
  getValueLabel?: (value: number, details: GaugeValueLabelDetails) => string;
  /** Whether the value is shown as text next to the bar. */
  showValue?: boolean;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
  /** The parts, placed by the host; the root then renders only these. */
  children?: JSX.Element;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** What `ProgressValue`'s render function and the parts read. */
export type ProgressPartState = GaugePartState;

export function Progress(props: ProgressProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "value",
    "min",
    "max",
    "label",
    "valueText",
    "format",
    "locale",
    "getValueLabel",
    "showValue",
    "showLabel",
    "children",
  ]);
  const valueText = (): string | undefined =>
    gaugeValueText(options.value, {
      min: options.min,
      max: options.max,
      valueText: options.valueText,
      format: options.format,
      locale: options.locale,
      getValueLabel: options.getValueLabel,
    });
  const handle = usePrimitive(progressPrimitive, () => {
    const text = valueText();
    return {
      ...(options.value === undefined ? {} : { value: options.value }),
      ...(options.min === undefined ? {} : { min: options.min }),
      ...(options.max === undefined ? {} : { max: options.max }),
      ...(options.label === undefined ? {} : { label: options.label }),
      ...(text === undefined ? {} : { valueText: text }),
      ...(options.showValue === undefined ? {} : { showValue: options.showValue }),
      ...(options.showLabel === undefined ? {} : { showLabel: options.showLabel }),
    };
  });
  const state = () =>
    handle.state() as { label?: string; shown: string; min: number; max: number; percent: number | undefined };
  const partState = (): GaugePartState => {
    const current = state();
    const value = options.value;
    return {
      value,
      min: current.min,
      max: current.max,
      percent: current.percent,
      text: current.shown,
      status: value === undefined ? "indeterminate" : value >= current.max ? "complete" : "progress",
    };
  };

  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });
  // Both are optional parts; usePart renders nothing when the primitive hides
  // them, so no extra Show is needed here.
  const labelPart = usePart(handle as never, "label", () => ({
    children: <>{state().label ?? "Progress"}</>,
  }));
  const valuePart = usePart(handle as never, "value", () => ({
    children: <>{state().shown ?? ""}</>,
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
            {valuePart}
          </>
        );
      }}
    />
  );
}

const parts = createGaugeParts("Progress");

/** The visible name inside a `Progress` with children; the primitive keeps it aria-hidden. */
export const ProgressLabel = parts.Label;
/** The track inside a `Progress` with children. */
export const ProgressTrack = parts.Track;
/** The bar, sized from the value's share. */
export const ProgressIndicator = parts.Indicator;
/** The readout: the value text, or the render function's rendering of the part state. */
export const ProgressValue = parts.Value;
