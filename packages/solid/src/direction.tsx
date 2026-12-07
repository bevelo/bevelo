// A writing-direction provider.
//
// The Solid headless path: `@bevelo/core`'s directionPrimitive owns the `dir`
// attribute and nothing else. The DOM's inherited direction is the context — a
// portalled panel asks its own ancestor rather than a kit context that the
// portal would leave behind — so the provider's whole job is to put the
// attribute where :dir() and every direction-aware component can read it.
//
// @stable — follows semver.

import type { JSX } from "solid-js";
import { directionPrimitive } from "@bevelo/core";
import type { Direction } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostChannels } from "./headless-props";

/** Props for `Direction`. */
export interface DirectionProps {
  direction?: Direction;
  /** The subtree the provider wraps. */
  children?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
}

export function Direction(props: DirectionProps): JSX.Element {
  const handle = usePrimitive(
    directionPrimitive,
    () => (props.direction === undefined ? {} : { direction: props.direction }),
  );
  const content = usePart(handle, "content", () => ({ children: props.children }));
  return usePart(handle, "root", () => ({
    ...hostChannels(props as unknown as Record<string, unknown>),
    children: content,
  }));
}
