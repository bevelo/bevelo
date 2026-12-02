// <bevelo-resizable> — strict custom element: panels separated by draggable,
// keyboard-operable handles. Each light-DOM child element fills the panel at
// its position in `panels`; `bevelo-resize` reports the new sizes.
//
// @experimental — the distribution's shape may change in any minor release.

import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import type { Child, ResizablePanel } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

export const UiResizableElement = defineStrictElement(resizablePrimitive, {
  tag: "bevelo-resizable",
  events: {
    onResize: "bevelo-resize",
  },
  compose: ({ part, slot, options }) => {
    const panels = (options.panels ?? []) as readonly ResizablePanel[];
    const contents = slot.filter((node) => node.nodeType === 1);
    const children: Child[] = [];
    panels.forEach((panel, index) => {
      if (index > 0) children.push(part("handle", [], { key: `separator:${index - 1}` }, { index: index - 1 }));
      const content = contents[index];
      children.push(part("panel", content === undefined ? [] : [content], { key: `panel:${panel.id}` }, { index }));
    });
    return [part("root", children)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-resizable": InstanceType<typeof UiResizableElement>;
  }
}
