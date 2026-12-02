// <bevelo-breadcrumb> — strict custom element: the primitive collapses the trail
// past `max-items` into an ellipsis and marks the last entry as the current
// page. `bevelo-navigate` reports a link activation as `[item, event]`.
//
// @experimental — the distribution's shape may change in any minor release.

import { breadcrumbPrimitive } from "@bevelo/core/primitives/breadcrumb";
import type { BreadcrumbEntry } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

export const UiBreadcrumbElement = defineStrictElement(breadcrumbPrimitive, {
  tag: "bevelo-breadcrumb",
  events: {
    onNavigate: "bevelo-navigate",
  },
  compose: ({ part, instance }) => {
    const state = instance.get() as { entries?: readonly BreadcrumbEntry[]; lastIndex?: number; separator?: string };
    const lastIndex = state.lastIndex ?? -1;
    const separator = state.separator ?? "/";
    const trail = (state.entries ?? []).map((entry, index) => {
      if (entry.kind === "gap") return part("ellipsis", ["…"], { key: `gap:${index}` }, { index });
      const name = entry.index === lastIndex ? "page" : entry.item.href === undefined ? "text" : "link";
      return part(
        "item",
        [part(name, [entry.item.label], {}, { index }), part("separator", [separator], {}, { index })],
        { key: `item:${index}` },
        { index },
      );
    });
    return [part("root", [part("list", trail)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-breadcrumb": InstanceType<typeof UiBreadcrumbElement>;
  }
}
