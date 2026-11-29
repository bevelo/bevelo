// An aspect-ratio box: a frame that keeps its shape while its width changes.
//
// The ratio is a number, not a width and a height, because that is the form CSS
// takes ("aspect-ratio: 1.7777") and two integers invite the question of which
// one the host got wrong. A ratio that cannot hold a box — zero, a negative,
// NaN, infinity — is dropped instead of clamped: a 0-height frame is what a
// mistaken caller asked for, and silently painting a square would hide the bug.
//
// The frame's `frame` part is the same element as `root`: the view-based
// component marks its root with data-part="frame", and the composition surface
// the parts generator produces is named after that attribute. Both names are
// defined here so the generated React/Solid surfaces keep their exported names
// without the adapter inventing a second element.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** Whether a ratio describes a box: finite and strictly positive. */
export function usableRatio(ratio: number): boolean {
  return Number.isFinite(ratio) && ratio > 0;
}

export type PrimitiveAspectRatioOptions = {
  /** Width divided by height: 16 / 9 is 1.7777. */
  ratio?: number;
};

export type PrimitiveAspectRatioState = {
  ratio: number;
  usable: boolean;
};

export const aspectRatioPrimitive = definePrimitive<
  PrimitiveAspectRatioOptions,
  PrimitiveAspectRatioState
>({
  name: "aspect-ratio",
  defaults: { ratio: 1 },
  options: {
    ratio: "number",
  },
  state: (options) => {
    const ratio = options.ratio ?? 1;
    return { ratio, usable: usableRatio(ratio) };
  },
  sync: (options) => {
    const ratio = options.ratio ?? 1;
    return { ratio, usable: usableRatio(ratio) };
  },
  slots: (_state, options) => {
    const ratio = options.ratio ?? 1;
    const usable = usableRatio(ratio);
    const frame = {
      tag: "div",
      state: () => ({ ratio, usable }),
      attrs: (): Record<string, AttrValue> => ({
        "data-slot": "aspect-ratio",
        "data-part": "frame",
        "data-ratio": usable ? String(ratio) : undefined,
        "data-unusable-ratio": usable ? undefined : "",
        style: usable ? "aspect-ratio: " + String(ratio) : undefined,
      }),
    };
    return {
      root: frame,
      // The generated composition surface's own name for the same element.
      frame,
      /** Where the adapter puts the host's nodes: a frame wraps arbitrary content. */
      content: {
        tag: "div",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "content" }),
      },
    };
  },
});
