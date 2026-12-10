// <bevelo-skeleton> — strict custom element: a loading placeholder. A text
// skeleton with more than one line renders one line part per line.
//
// @stable — follows semver.

import { skeletonPrimitive } from "@bevelo/core/primitives/skeleton";
import { defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

export const UiSkeletonElement = defineStrictElement(skeletonPrimitive, {
  tag: "bevelo-skeleton",
  events: {},
  compose: ({ part, instance }) => {
    const state = instance.get() as { shape?: string; lines?: number };
    const count = state.shape === "text" ? (state.lines ?? 1) : 1;
    const lines: StrictTreeChild[] = [];
    if (count > 1) {
      for (let index = 0; index < count; index += 1) lines.push(part("line", [], {}, { index }));
    }
    return [part("root", lines)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-skeleton": InstanceType<typeof UiSkeletonElement>;
  }
}
