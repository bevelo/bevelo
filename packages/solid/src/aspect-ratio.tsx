// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// The Solid headless path: `@bevelo/core`'s aspectRatioPrimitive owns the
// frame's attributes and its `aspect-ratio` declaration; Solid owns the element,
// so `class`, `style` and `data-*` reach the same frame. The host's nodes go
// into the content part.
//
// A ratio the frame cannot hold (zero, negative, NaN, infinity) drops the
// declaration and marks the frame `data-unusable-ratio` rather than painting a
// square.
//
// @stable — follows semver.

import type { JSX } from "solid-js";
import { aspectRatioPrimitive } from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import { hostChannels } from "./headless-props";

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
    ...hostChannels(props as unknown as Record<string, unknown>),
    children: content,
  }));
}
