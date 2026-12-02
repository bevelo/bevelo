// <bevelo-menubar> — strict custom element: a horizontal bar of menu triggers with
// roving focus. `bevelo-menu-open` and `bevelo-menu-close` report which trigger's menu
// the host should show; pair each with a <bevelo-menu> anchored to it.
//
// @experimental — the distribution's shape may change in any minor release.

import { menubarPrimitive } from "@bevelo/core/primitives/menubar";
import { defineStrictElement } from "../strict/element";

interface MenubarItem {
  readonly value: string;
  readonly label: string;
}

export const UiMenubarElement = defineStrictElement(menubarPrimitive, {
  tag: "bevelo-menubar",
  events: {
    onMenuOpen: "bevelo-menu-open",
    onMenuClose: "bevelo-menu-close",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly MenubarItem[];
    return [part("root", items.map((item, index) => part("menu-trigger", [item.label], { key: item.value }, { index })))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-menubar": InstanceType<typeof UiMenubarElement>;
  }
}
