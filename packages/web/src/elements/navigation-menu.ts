// <bevelo-navigation-menu> — strict custom element: a list of triggers, a moving
// indicator, and a viewport that shows the open item's content. Each item's
// `content` is a description list; hover intent and keyboard opening are the
// primitive's.
//
// @experimental — the distribution's shape may change in any minor release.

import { navigationMenuPrimitive } from "@bevelo/core/primitives/navigation-menu";
import type { NavigationMenuItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";

export const UiNavigationMenuElement = defineStrictElement(navigationMenuPrimitive, {
  tag: "bevelo-navigation-menu",
  events: {
    onOpenChange: "bevelo-open-change",
  },
  compose: ({ part, instance, options }) => {
    const items = (options.items ?? []) as readonly NavigationMenuItem[];
    const open = (instance.api as { visibleOpenId(): string | undefined }).visibleOpenId();
    const rows = items.map((item, index) =>
      part("item", [part("trigger", [item.label], {}, { index })], { key: "item:" + item.id }, { index }),
    );
    const panels = items.map((item, index) =>
      part("panel", item.id === open ? asChildren(item.content) : [], { key: "panel:" + item.id }, { index }),
    );
    return [part("root", [part("list", rows), part("indicator"), part("viewport", panels)])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-navigation-menu": InstanceType<typeof UiNavigationMenuElement>;
  }
}
