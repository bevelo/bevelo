// <bevelo-waterfall> — strict custom element: a masonry layout that places items
// into the shortest column. Each light-DOM child element is the content of the
// item at its position in `items`.
//
// @experimental — the distribution's shape may change in any minor release.

import { waterfallPrimitive } from "@bevelo/core/primitives/waterfall";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

export const UiWaterfallElement = defineStrictElement(waterfallPrimitive, {
  tag: "bevelo-waterfall",
  events: {
    onVisibleChange: "bevelo-visible-change",
  },
  compose: ({ part, slot, instance }) => {
    const placements = (instance.api as { placements(): readonly { id: string }[] }).placements();
    const contents = slot.filter((node) => node.nodeType === 1);
    const items: Child[] = placements.map((placement, index) => {
      const content = contents[index];
      return part("item", content === undefined ? [] : [content], { key: placement.id }, { index });
    });
    return [part("root", [...items, part("spacer")])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-waterfall": InstanceType<typeof UiWaterfallElement>;
  }
}
