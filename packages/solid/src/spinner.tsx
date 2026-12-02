// A spinner on the headless primitive.
//
// A spinner sits inline beside the text it belongs to, so the wrapper renders
// the component's own element directly: no container between them. Solid owns
// both spans; the primitive owns the attributes and the rule that decides when
// the ring speaks.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { spinnerPrimitive } from "@bevelo/core";
import type { PrimitiveSpinnerOptions, PrimitiveSpinnerSize } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";

/** Props for `Spinner`. */
export type SpinnerProps = {
  /** `sm` beside text, `md` on its own, `lg` for a full-surface load. */
  size?: PrimitiveSpinnerSize;
  /** The accessible name; empty makes a decorative ring. */
  label?: string;
  /** Renders the ring with no announcement, for a loader that already speaks. */
  decorative?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
  ref?: (element: Element) => void;
};

/** The host's own element props: class, style, data-* and aria-*. */
function hostProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (props["class"] !== undefined) {
    out["class"] = props["class"];
  }
  if (props["style"] !== undefined) {
    out["style"] = props["style"];
  }
  for (const key of Object.keys(props)) {
    if (key.startsWith("data-") || key.startsWith("aria-")) {
      out[key] = props[key];
    }
  }
  return out;
}

/**
 * An indeterminate wait. It carries `role="status"` and its label, so a screen
 * reader hears what is loading; `decorative` keeps the ring and drops the
 * announcement.
 */
export function Spinner(props: SpinnerProps): JSX.Element {
  const [options, host] = splitProps(props, ["size", "label", "decorative"]);
  const handle = usePrimitive(spinnerPrimitive, () => options as PrimitiveSpinnerOptions);
  const ring = usePart(handle as never, "ring");
  const ref = (): unknown => (host as Record<string, unknown>)["ref"];
  return usePart(handle as never, "root", () => ({
    ...hostProps(host as Record<string, unknown>),
    ...(ref() === undefined ? {} : { ref: ref() }),
    children: ring,
  })) as JSX.Element;
}

export { SpinnerRootPart, SpinnerRingPart } from "./spinner-parts";
export type { SpinnerRootPartProps } from "./spinner-parts";
