// <bevelo-toolbar> — strict custom element: buttons, links, inputs, separators and
// groups sharing one tab stop with arrow-key movement. `bevelo-click` reports the
// activated item's value; `api.focus()` moves focus to the entry holding the
// tab stop.
//
// @stable — follows semver.

import { toolbarPrimitive } from "@bevelo/core/primitives/toolbar";
import type { PrimitiveToolbarApi, ToolbarItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import type { StrictElementContext } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

function renderItem(part: StrictElementContext["part"], item: ToolbarItem): StrictTreeChild {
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
  extendApi: (api: PrimitiveToolbarApi): UiToolbarApi => ({
    get activeValue() {
      return api.activeValue;
    },
    focusItem: (value) => api.focusItem(value),
    trackFocus: (value) => api.trackFocus(value),
    focus: () => api.focusItem(api.activeValue),
  }),
});

/** `<bevelo-toolbar>`'s `api`: the primitive's plus `focus()`. */
export type UiToolbarApi = PrimitiveToolbarApi & {
  /** Moves focus to the entry that holds the tab stop. */
  focus(): void;
};

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toolbar": InstanceType<typeof UiToolbarElement>;
  }
}
