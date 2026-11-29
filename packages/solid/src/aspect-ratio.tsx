// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// The Solid headless path: `@ui-kit/core`'s aspectRatioPrimitive owns the
// frame's attributes and its `aspect-ratio` declaration; Solid owns the element,
// so `class`, `style` and `data-*` reach the same frame. The host's nodes go
// into the content part.
//
// A ratio the frame cannot hold (zero, negative, NaN, infinity) drops the
// declaration and marks the frame `data-unusable-ratio` rather than painting a
// square.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import { aspectRatioPrimitive } from "@ui-kit/core";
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

/** Props for `AspectRatio`. */
export interface AspectRatioProps {
  /** Width divided by height: 16 / 9 is 1.7777. */
  ratio?: number;
  children?: JSX.Element;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
}

export function AspectRatio(props: AspectRatioProps): JSX.Element {
  const handle = usePrimitive(
    aspectRatioPrimitive,
    () => (props.ratio === undefined ? {} : { ratio: props.ratio }),
  );
  const content = usePart(handle, "content", () => ({ children: props.children }));
  return usePart(handle, "root", () => ({
    ...channels(props as unknown as Record<string, unknown>),
    children: content,
  }));
}
