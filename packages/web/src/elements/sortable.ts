// <bevelo-sortable> — strict custom element: a reorderable list driven by pointer
// and keyboard, with screen-reader instructions and announcements. `items` is
// the id order; each light-DOM child element is the content of the item at its
// position (an item without one shows its id). `bevelo-sort-change` reports the
// new order.
//
// @experimental — the distribution's shape may change in any minor release.

import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { defineStrictElement } from "../strict/element";

export const UiSortableElement = defineStrictElement(sortableStrictPrimitive, {
  tag: "bevelo-sortable",
  events: {
    onSortChange: "bevelo-sort-change",
    onSelectionChange: "bevelo-selection-change",
  },
  compose: ({ part, slot, options }) => {
    const ids = (options.items ?? []) as readonly string[];
    const contents = slot.filter((node) => node.nodeType === 1);
    const items = ids.map((id, index) => {
      const content = contents[index];
      return part("item", content === undefined ? [id] : [content], { key: id }, { index });
    });
    return [part("root", [part("instructions"), part("announcer"), ...items])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-sortable": InstanceType<typeof UiSortableElement>;
  }
}
