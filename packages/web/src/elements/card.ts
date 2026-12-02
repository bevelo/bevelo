// <bevelo-card> — strict custom element: header (title, description, action),
// content and footer. Light-DOM children are the content; `slot="action"` and
// `slot="footer"` children (or the matching properties) fill those regions.
//
// @experimental — the distribution's shape may change in any minor release.

import { cardPrimitive } from "@bevelo/core/primitives/card";
import { asChildren, defineStrictElement } from "../strict/element";

export const UiCardElement = defineStrictElement(cardPrimitive, {
  tag: "bevelo-card",
  events: {},
  slots: { action: "action", footer: "footer" },
  compose: ({ part, slot, options }) => {
    const title = typeof options.title === "string" ? [options.title] : [];
    const description = typeof options.description === "string" ? [options.description] : [];
    const header = part("header", [
      part("title", title),
      part("description", description),
      part("action", asChildren(options.action)),
    ]);
    const body = { tag: "div", key: "body", attrs: { "data-slot": "content" }, children: slot as never };
    return [part("root", [header, part("content", [body]), part("footer", asChildren(options.footer))])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-card": InstanceType<typeof UiCardElement>;
  }
}
