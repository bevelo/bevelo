// A spinner: an indeterminate wait, announced once.
//
// No content slot and no events: the label is the accessible name the status
// region carries. `decorative` is the composition case — a loader drawing a
// spinner beside its own label must not announce the wait twice.
//
// The wrapper renders the component's own element directly: a spinner sits
// inline beside the text it belongs to, where a container would add a block-level
// node between them. React owns both spans; the primitive owns the attributes
// and the rule that decides when the ring speaks.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { CSSProperties, ReactNode, Ref } from "react";
import { spinnerPrimitive } from "@ui-kit/core";
import type { PrimitiveSpinnerOptions, PrimitiveSpinnerSize } from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { usePart, usePrimitive } from "./headless";
import type { RenderProp } from "./primitive";

/** Props for `Spinner`. */
export type SpinnerProps = {
  /** `sm` beside text, `md` on its own, `lg` for a full-surface load. */
  size?: PrimitiveSpinnerSize;
  /** The accessible name; empty makes a decorative ring. */
  label?: string;
  /** Renders the ring with no announcement, for a loader that already speaks. */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/**
 * An indeterminate wait. It carries `role="status"` and its label, so a screen
 * reader hears what is loading; `decorative` keeps the ring and drops the
 * announcement.
 */
export function Spinner(props: SpinnerProps): ReactNode {
  const { size, label, decorative, className, style, render, ref, ...rest } = props;
  const options: PrimitiveSpinnerOptions = {
    ...(size === undefined ? {} : { size }),
    ...(label === undefined ? {} : { label }),
    ...(decorative === undefined ? {} : { decorative }),
  };
  const handle = usePrimitive(spinnerPrimitive, options);
  const channels = hostChannelProps({
    className,
    style,
    ...rest,
  });
  const ring = usePart(handle as never, "ring");
  return usePart(
    handle as never,
    "root",
    { ...channels, ref, children: ring },
    render as never,
  );
}

export { SpinnerRoot, SpinnerRing } from "./spinner-parts";
export type { SpinnerRootProps } from "./spinner-parts";
