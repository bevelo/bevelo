// <bevelo-toolbar> — strict custom element: buttons, links, inputs, separators and
// groups sharing one tab stop with arrow-key movement. `bevelo-click` reports the
// activated item's value.
//
// @experimental — the distribution's shape may change in any minor release.

import { toolbarPrimitive } from "@bevelo/core/primitives/toolbar";
import type { Child, ToolbarItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import type { StrictElementContext } from "../strict/element";

function renderItem(part: StrictElementContext["part"], item: ToolbarItem): Child {
  const address = { scope: item.value };
  if (item.kind === "group") return part("group", item.items.map((child) => renderItem(part, child)), { key: item.value }, address);
  if (item.kind === "separator" || item.kind === "input") return part(item.kind, [], { key: item.value }, address);
  return part(item.kind ?? "button", [...asChildren(item.icon), item.label], { key: item.value }, address);
}

export const UiToolbarElement = defineStrictElement(toolbarPrimitive, {
  tag: "bevelo-toolbar",
  events: {
    onClick: "bevelo-click",
  },
  compose: ({ part, options }) => [part("root", ((options.items ?? []) as readonly ToolbarItem[]).map((item) => renderItem(part, item)))],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toolbar": InstanceType<typeof UiToolbarElement>;
  }
}
