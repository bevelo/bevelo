// <bevelo-sortable> — strict custom element: a reorderable list driven by pointer
// and keyboard, with screen-reader instructions and announcements. `items` is
// the id order; each light-DOM child element is the content of the item at its
// position (an item without one shows its id). `bevelo-sort-change` reports the
// new order.
//
// A child may mark a descendant (or itself) `data-part="handle"`: after each
// render the element writes the primitive's handle attributes onto it, and
// with `handle-only` set only that element starts a pointer drag.
//
// @stable — follows semver.

import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { defineStrictElement } from "../strict/element";

export const UiSortableElement = defineStrictElement(sortableStrictPrimitive, {
  tag: "bevelo-sortable",
  events: {
    onSortChange: "bevelo-sort-change",
    onSortCommit: "bevelo-sort-commit",
    onSelectionChange: "bevelo-selection-change",
  },
  compose: ({ part, slot, options, instance }) => {
    const ids = (options.items ?? []) as readonly string[];
    const contents = slot.filter((node) => node.nodeType === 1);
    const items = ids.map((id, index) => {
      const content = contents[index];
      return part("item", content === undefined ? [id] : [content], { key: id }, { id });
    });
    const text = (instance.part("instructions")?.state as { text?: string } | undefined)?.text ?? "";
    return [part("root", [part("instructions", [text]), part("announcer"), ...items])];
  },
  afterRender: (host, instance) => {
    const ids = (instance.options().items ?? []) as readonly string[];
    ids.forEach((id) => {
      const row = [...host.querySelectorAll<HTMLElement>("[data-id]")].find((element) => element.getAttribute("data-id") === id);
      const handle = row?.querySelector('[data-part="handle"]');
      if (handle === null || handle === undefined) return;
      for (const [name, value] of Object.entries(instance.part("handle", { id })?.attrs ?? {})) {
        if (value === undefined || value === null || value === false) continue;
        const text = value === true ? "" : String(value);
        if (handle.getAttribute(name) !== text) handle.setAttribute(name, text);
      }
    });
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-sortable": InstanceType<typeof UiSortableElement>;
  }
}
