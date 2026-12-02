// <bevelo-empty-state> — strict custom element: icon, heading, body, description
// and action. Light-DOM children are the body; `slot="icon"` and
// `slot="action"` children (or the matching properties) fill those regions.
//
// @experimental — the distribution's shape may change in any minor release.

import { emptyStatePrimitive } from "@bevelo/core/primitives/empty-state";
import type { Child } from "@bevelo/core";
import { asChildren, defineStrictElement, hasContent } from "../strict/element";

export const UiEmptyStateElement = defineStrictElement(emptyStatePrimitive, {
  tag: "bevelo-empty-state",
  events: {},
  slots: { icon: "icon", action: "action" },
  compose: ({ part, slot, options }) => {
    const title = typeof options.title === "string" ? options.title : "";
    const description = typeof options.description === "string" ? options.description : "";
    const children: Child[] = [];
    if (hasContent(options.icon)) children.push(part("icon", asChildren(options.icon)));
    if (title !== "") children.push(part("title", [title]));
    children.push(part("content", slot));
    if (description !== "") children.push(part("description", [description]));
    if (hasContent(options.action)) children.push(part("action", asChildren(options.action)));
    return [part("root", children)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-empty-state": InstanceType<typeof UiEmptyStateElement>;
  }
}
