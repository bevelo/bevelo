/**
 * @stable
 *
 * The headless path: the primitive computes the clamp, the share and the
 * indeterminate decision through core's gauge foundation; React owns the
 * elements. One `<div role="progressbar">` with an optional visible label, a
 * track with a bar inside it and an optional value readout — the markup the
 * view-based component rendered, with no container around it (a progress bar
 * lives in compact rows).
 *
 * The composition surface — `ProgressRoot` and one component per part — stays in
 * ./progress-parts: those parts are still backed by the view component until
 * their own migration.
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { progressPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replaces the root element with the host's own. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  ref?: Ref<unknown>;
} & Record<`data-${string}`, string | number | boolean | undefined>;

/** The host's own props, with the ARIA/data conventions the kit documents. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) {
      continue;
    }
    if (name.startsWith("data-")) {
      if (value === false) {
        continue;
      }
      out[name] = value === true ? "" : value;
      continue;
    }
    if (name.startsWith("aria-")) {
      out[name] = value === true ? "true" : value === false ? "false" : value;
      continue;
    }
    out[name] = value;
  }
  return out;
}

export function Progress(props: ProgressProps): ReactNode {
  const { value, min, max, label, valueText, showValue, showLabel, render, ...rest } = props;
  const handle = usePrimitive(progressPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(label === undefined ? {} : { label }),
    ...(valueText === undefined ? {} : { valueText }),
    ...(showValue === undefined ? {} : { showValue }),
    ...(showLabel === undefined ? {} : { showLabel }),
  });
  const state = handle.state as { label?: string; shown?: string };

  const labelPart = usePart(handle as never, "label", {
    children: state.label ?? "Progress",
  });
  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });
  const valuePart = usePart(handle as never, "value", {
    children: state.shown ?? "",
  });

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, labelPart, track, valuePart),
    },
    render,
  );
}

export {
  ProgressBar,
  ProgressLabel,
  ProgressRoot,
  ProgressTrack,
  ProgressValue,
} from "./progress-parts";
export type { ProgressRootProps } from "./progress-parts";
