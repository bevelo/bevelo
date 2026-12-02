// <bevelo-button> — the button as a strict custom element: the headless primitive
// owns the press machine, the attributes and the parts; the element owns every
// node. The composition renders once into light DOM and patches in place, so a
// label edit does not recreate the button and steal its focus.
//
// Light-DOM children present before connect are adopted into the content slot,
// matching the documented content contract. No shadow root: the kit's
// stylesheet is page-global and its DOM is queried by page code.
//
// @experimental — the distribution's shape may change in any minor release.

import { buttonPrimitive } from "@bevelo/core/primitives/button";
import { defineStrictElement } from "../strict/element";
import type { StrictElementClass } from "../strict/element";

export const UiButtonElement: StrictElementClass<typeof buttonPrimitive, { onClick: "bevelo-click" }> = defineStrictElement(buttonPrimitive, {
  tag: "bevelo-button",
  bindings: {
    disabled: "boolean",
    focusableWhenDisabled: "boolean",
    type: "text",
    variant: "text",
    label: "text",
  },
  events: {
    onClick: "bevelo-click",
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    const content = part("content", slot.length > 0 ? [...slot] : []);
    const children = label === "" ? [content] : [content, label];
    return [part("root", children)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-button": InstanceType<typeof UiButtonElement>;
  }
}
