// <bevelo-timeline> — strict custom element: one item per entry with an icon, a
// connector, title, status, description and time.
//
// @experimental — the distribution's shape may change in any minor release.

import { timelinePrimitive } from "@bevelo/core/primitives/timeline";
import type { TimelineItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";

export const UiTimelineElement = defineStrictElement(timelinePrimitive, {
  tag: "bevelo-timeline",
  events: {},
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly TimelineItem[];
    const rows = items.map((item, index) => {
      const address = { index };
      return part(
        "item",
        [
          part("icon", asChildren(item.icon), {}, address),
          part("connector", [], {}, address),
          part("title", [item.title], {}, address),
          part("status", [item.status ?? "pending"], {}, address),
          part("description", asChildren(item.description), {}, address),
          part("time", asChildren(item.time), {}, address),
        ],
        { key: item.id },
        address,
      );
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-timeline": InstanceType<typeof UiTimelineElement>;
  }
}
