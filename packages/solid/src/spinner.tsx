// A spinner on the headless primitive.
//
// A spinner sits inline beside the text it belongs to, so the wrapper renders
// the component's own element directly: no container between them. Solid owns
// both spans; the primitive owns the attributes and the rule that decides when
// the ring speaks.
//
// @stable — follows semver.

import { splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { spinnerPrimitive } from "@bevelo/core";
import type { PrimitiveSpinnerOptions, PrimitiveSpinnerSize } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostDataProps } from "./headless-props";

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

/**
 * An indeterminate wait. It carries `role="status"` and its label, so a screen
 * reader hears what is loading; `decorative` keeps the ring and drops the
 * announcement.
 */
export function Spinner(props: SpinnerProps): JSX.Element {
  const [options, host] = splitProps(props, ["size", "label", "decorative"]);
  const handle = usePrimitive(spinnerPrimitive, () => options as PrimitiveSpinnerOptions);
  const ring = usePart(handle as never, "ring");
  return usePart(handle as never, "root", () => ({
    ...hostDataProps(host as Record<string, unknown>, ["ref"]),
    children: ring,
  })) as JSX.Element;
}

export { SpinnerRootPart, SpinnerRingPart } from "./spinner-parts";
export type { SpinnerRootPartProps } from "./spinner-parts";
