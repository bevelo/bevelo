// <bevelo-accordion> — strict custom element: items arrive as a property (an
// array has no string form), the focus movement is the chained keydown the
// adapters document — the primitive moves the tab stop, the element focuses
// the matching trigger.
//
// @experimental — the distribution's shape may change in any minor release.

import { accordionPrimitive } from "@bevelo/core/primitives/accordion";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

export const UiAccordionElement = defineStrictElement(accordionPrimitive, {
  tag: "bevelo-accordion",
  bindings: {
    value: "list",
    type: "text",
    collapsible: "boolean",
    disabled: "boolean",
    headingLevel: "number",
    keepMounted: "boolean",
    id: "text",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly { value: string; label: string; content?: readonly Child[] }[];
    const rows = items.map((item, index) => {
      const address = { index };
      const trigger = part("trigger", [item.label], {}, address);
      const header = part("header", [trigger], {}, address);
      const panel = part("panel", item.content === undefined ? [] : [...item.content], {}, address);
      return part("item", [header, panel], { key: item.value }, address);
    });
    return [part("root", rows)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-accordion": InstanceType<typeof UiAccordionElement>;
  }
}
