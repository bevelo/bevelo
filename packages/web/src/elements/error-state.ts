// <bevelo-error-state> — strict custom element: icon, heading, body, description,
// a retry button that reports `bevelo-retry`, and an action region. Light-DOM children are the body; `slot="icon"` and
// `slot="action"` children (or the matching properties) fill those regions.
// The retry button renders when the host carries `retry-label`.
//
// @experimental — the distribution's shape may change in any minor release.

import { errorStatePrimitive } from "@bevelo/core/primitives/error-state";
import type { Child } from "@bevelo/core";
import { asChildren, defineStrictElement, hasContent } from "../strict/element";

export const UiErrorStateElement = defineStrictElement(errorStatePrimitive, {
  tag: "bevelo-error-state",
  events: {
    onRetry: "bevelo-retry",
  },
  slots: { icon: "icon", action: "action" },
  compose: ({ part, slot, options, host }) => {
    const title = typeof options.title === "string" ? options.title : "";
    const description = typeof options.description === "string" ? options.description : "";
    const retryLabel = typeof options.retryLabel === "string" ? options.retryLabel : "";
    const showRetry = host?.hasAttribute("retry-label") === true;
    const children: Child[] = [];
    if (hasContent(options.icon)) children.push(part("icon", asChildren(options.icon)));
    if (title !== "") children.push(part("title", [title]));
    children.push(part("content", slot));
    if (description !== "") children.push(part("description", [description]));
    if (showRetry || hasContent(options.action)) {
      const retry = showRetry ? [part("retry", [retryLabel])] : [];
      children.push(part("action", [...retry, ...asChildren(options.action)]));
    }
    return [part("root", children)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-error-state": InstanceType<typeof UiErrorStateElement>;
  }
}
