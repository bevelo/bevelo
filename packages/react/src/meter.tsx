/**
 * @stable
 *
 * The headless path: the primitive computes the value's share and the HTML
 * meter state through core's gauge foundation; React owns the elements. One
 * `<div role="meter">` with an optional visible label, a track and a bar inside
 * it — the markup the view-based component rendered, with no container around it
 * (a meter sits beside the number it qualifies).
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { meterPrimitive } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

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

export function Meter(props: MeterProps): ReactNode {
  const { value, min, max, low, high, optimum, label, valueText, showLabel, render, ...rest } =
    props;
  const handle = usePrimitive(meterPrimitive, {
    ...(value === undefined ? {} : { value }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(low === undefined ? {} : { low }),
    ...(high === undefined ? {} : { high }),
    ...(optimum === undefined ? {} : { optimum }),
    ...(label === undefined ? {} : { label }),
    ...(valueText === undefined ? {} : { valueText }),
    ...(showLabel === undefined ? {} : { showLabel }),
  });
  const state = handle.state as { label?: string; showLabel?: boolean; valueText?: string };

  // The label part exists only when asked for; asking unconditionally keeps the
  // hook order stable and returns null when the primitive hides it.
  const labelPart = usePart(handle as never, "label", {
    children: state.label ?? "Meter",
  });
  const bar = usePart(handle as never, "bar");
  const track = usePart(handle as never, "track", { children: bar });

  return usePart<PrimitiveState>(
    handle as never,
    "root",
    {
      ...hostProps(rest as Record<string, unknown>),
      children: createElement(Fragment, null, labelPart, track),
    },
    render,
  );
}

export { MeterBar, MeterLabel, MeterTrack } from "./meter-parts";
export type { MeterRootProps } from "./meter-parts";
