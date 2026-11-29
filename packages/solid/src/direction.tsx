// A writing-direction provider.
//
// The Solid headless path: `@ui-kit/core`'s directionPrimitive owns the `dir`
// attribute and nothing else. The DOM's inherited direction is the context — a
// portalled panel asks its own ancestor rather than a kit context that the
// portal would leave behind — so the provider's whole job is to put the
// attribute where :dir() and every direction-aware component can read it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import { directionPrimitive } from "@ui-kit/core";
import type { Direction } from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";

/** The host's own channels: its class spellings, style and data-/aria- attributes. */
function channels(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(props)) {
    if (name === "class" || name === "className" || name === "style") {
      out[name] = props[name];
      continue;
    }
    if (name.startsWith("data-") || name.startsWith("aria-")) {
      out[name] = props[name];
    }
  }
  return out;
}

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
    ...channels(props as unknown as Record<string, unknown>),
    children: content,
  }));
}
