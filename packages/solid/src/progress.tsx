// A progress bar — the Solid headless path.
//
// The primitive computes the clamp, the share and the indeterminate decision
// through core's gauge foundation; Solid owns the elements. One
// `<div role="progressbar">` with an optional visible label, a track with a bar
// inside it and an optional value readout — no container around it (a progress
// bar lives in compact rows).
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { progressPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";

export type ProgressProps = {
  /** The current value; omit for an indeterminate bar. */
  value?: number;
  min?: number;
  max?: number;
  /** Accessible name. */
  label?: string;
  /** Human-readable value, preferred by assistive technology over the number. */
  valueText?: string;
  /** Whether the value is shown as text next to the bar. */
  showValue?: boolean;
  /** Whether the accessible name is also rendered as visible text. */
  showLabel?: boolean;
  class?: string;
  style?: JSX.CSSProperties | string;
  id?: string;
  ref?: unknown;
} & Record<`data-${string}`, string | number | boolean | undefined>;

export function Progress(props: ProgressProps): JSX.Element {
  const [options, element] = splitProps(props, [
    "value",
    "min",
    "max",
    "label",
    "valueText",
    "showValue",
    "showLabel",
  ]);
  const handle = usePrimitive(progressPrimitive, () => ({
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.min === undefined ? {} : { min: options.min }),
    ...(options.max === undefined ? {} : { max: options.max }),
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(options.valueText === undefined ? {} : { valueText: options.valueText }),
    ...(options.showValue === undefined ? {} : { showValue: options.showValue }),
    ...(options.showLabel === undefined ? {} : { showLabel: options.showLabel }),
  }));
  const state = () => handle.state() as { label?: string; shown?: string };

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

  return usePart(handle as never, "root", () => ({
    ...(element as Record<string, unknown>),
    children: (
      <>
        {labelPart}
        {track}
        {valuePart}
      </>
    ),
  }));
}
