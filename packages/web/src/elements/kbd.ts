// <bevelo-kbd> — strict custom element: a key or a chord. Light-DOM children
// replace the generated keys; otherwise `keys` renders one key part per entry
// joined by the separator, or the label when there are none.
//
// @stable — follows semver.

import { kbdPrimitive } from "@bevelo/core/primitives/kbd";
import { defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

export const UiKbdElement = defineStrictElement(kbdPrimitive, {
  tag: "bevelo-kbd",
  events: {},
  compose: ({ part, slot, instance }) => {
    if (slot.length > 0) return [part("root", slot)];
    const state = instance.get() as { label?: string; keys?: readonly string[]; separator?: string };
    const keys = state.keys ?? [];
    if (keys.length === 0) return [part("root", [state.label ?? ""])];
    const nodes: StrictTreeChild[] = [];
    keys.forEach((key, index) => {
      if (index > 0) nodes.push(part("separator", [state.separator ?? "+"], {}, { index }));
      nodes.push(part("key", [key], {}, { index }));
    });
    return [part("root", nodes)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-kbd": InstanceType<typeof UiKbdElement>;
  }
}
