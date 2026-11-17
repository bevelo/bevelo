// An aspect ratio box: a frame that keeps its shape while its width changes.
//
// The ratio is a number, not a width and a height, because that is the form CSS
// takes ("aspect-ratio: 1.7777") and two integers invite the question of which
// one the host got wrong. A ratio that cannot hold a box — zero, a negative,
// NaN, infinity — is dropped instead of clamped: a 0-height frame is what a
// mistaken caller asked for, and silently painting a square would hide the bug.
//
// The rejected alternative is the padding-top percentage, the pre-2021
// technique: it makes the frame's height depend on its width's box in a way that
// breaks as soon as the frame is a grid or flex item, and it needs a positioned
// child to hold the content.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";

/** Whether a ratio describes a box: finite and strictly positive. */
export function usableRatio(ratio: number): boolean {
  return Number.isFinite(ratio) && ratio > 0;
}

export const aspectRatio = defineComponent({
  name: "aspect-ratio",
  props: {
    /** Width divided by height: 16 / 9 is 1.7777. */
    ratio: prop.number(1),
    children: prop.list<Child>([]),
  },
  setup({ props }) {
    // A frame wraps arbitrary content — often a kit component — so it offers a
    // content slot: an adapter portals the host's nodes there instead of asking
    // the description channel to convert them.
    const slots: Slots = {};
    return {
      slots,
      view() {
        const p = props();
        const usable = usableRatio(p.ratio);
        return {
          tag: "div",
          attrs: {
            "data-slot": "aspect-ratio",
            "data-part": "frame",
            "data-ratio": usable ? String(p.ratio) : undefined,
            "data-unusable-ratio": usable ? undefined : "",
            style: usable ? "aspect-ratio: " + String(p.ratio) : undefined,
          },
          children: [contentSlot(slots, "content", "div"), ...p.children],
        };
      },
    };
  },
});

/**
 * The component under a name the root barrel can spend.
 *
 * `aspectRatio` is already taken there by the geometry function in
 * foundation/image, which is a different thing with the same name: one computes a
 * ratio from two numbers, the other is a box that keeps a shape. The subpath
 * (`@ui-kit/core/aspect-ratio`) keeps the component's own name; the barrel
 * publishes this alias so a host importing from the root gets both.
 */
export const aspectRatioBox = aspectRatio;
