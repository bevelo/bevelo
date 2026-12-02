// <bevelo-alert> — strict custom element: the primitive picks the live-region role
// from the variant and owns dismissal. Light-DOM children are the body; a
// `slot="leading"` child (or the `leading` property) is the icon.
//
// @experimental — the distribution's shape may change in any minor release.

import { alertPrimitive } from "@bevelo/core/primitives/alert";
import type { Child } from "@bevelo/core";
import { asChildren, defineStrictElement, hasContent } from "../strict/element";

export const UiAlertElement = defineStrictElement(alertPrimitive, {
  tag: "bevelo-alert",
  events: {
    onDismiss: "bevelo-dismiss",
  },
  slots: { leading: "leading" },
  compose: ({ part, slot, options }) => {
    const title = typeof options.title === "string" ? options.title : "";
    const description = typeof options.description === "string" ? options.description : "";
    const children: Child[] = [];
    if (hasContent(options.leading)) children.push(part("icon", asChildren(options.leading)));
    if (title !== "") children.push(part("title", [title]));
    if (description !== "") children.push(part("description", [description]));
    children.push(part("content", slot));
    if (options.dismissible === true) {
      children.push(part("close", [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["×"] }]));
    }
    return [part("root", children)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-alert": InstanceType<typeof UiAlertElement>;
  }
}
