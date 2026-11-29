// A meter — the Solid headless path.
//
// The primitive computes the clamped value, its share and the HTML meter state
// through core's gauge foundation; Solid owns the elements. One
// `<div role="meter">` with an optional visible label, a track and a bar inside
// it — no container around it (a meter sits beside the number it qualifies).
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { meterPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";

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
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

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
    "showLabel",
  ]);
  const handle = usePrimitive(meterPrimitive, () => ({
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.min === undefined ? {} : { min: options.min }),
    ...(options.max === undefined ? {} : { max: options.max }),
    ...(options.low === undefined ? {} : { low: options.low }),
    ...(options.high === undefined ? {} : { high: options.high }),
    ...(options.optimum === undefined ? {} : { optimum: options.optimum }),
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(options.valueText === undefined ? {} : { valueText: options.valueText }),
    ...(options.showLabel === undefined ? {} : { showLabel: options.showLabel }),
  }));
  const state = () => handle.state() as { label?: string };

  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });
  // usePart renders nothing while the primitive hides the part, so the optional
  // label needs no Show of its own.
  const labelPart = usePart(handle as never, "label", () => ({
    children: <>{state().label ?? "Meter"}</>,
  }));

  return usePart(handle as never, "root", () => ({
    ...(element as Record<string, unknown>),
    children: (
      <>
        {labelPart}
        {track}
      </>
    ),
  }));
}
