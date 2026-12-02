// <bevelo-toggle> — strict custom element: the press machine is the primitive's,
// the pressed state is the host's (reports bevelo-change, does not flip alone).
//
// @experimental — the distribution's shape may change in any minor release.

import { togglePrimitive } from "@bevelo/core/primitives/toggle";
import { defineStrictElement } from "../strict/element";

export const UiToggleElement = defineStrictElement(togglePrimitive, {
  tag: "bevelo-toggle",
  bindings: {
    pressed: "boolean",
    defaultPressed: "boolean",
    disabled: "boolean",
    label: "text",
    ariaLabel: "text",
    labelledBy: "text",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    const children = [...slot];
    if (label !== "") children.push(label);
    return [part("root", [part("icon"), ...children])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toggle": InstanceType<typeof UiToggleElement>;
  }
}
