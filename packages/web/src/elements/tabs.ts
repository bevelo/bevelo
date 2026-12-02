// <bevelo-tabs> — strict custom element: items are a property, while focus movement
// and indicator measurement live in Core's slot `bind` hooks via `tabsPrimitive`.
//
// @experimental — the distribution's shape may change in any minor release.

import { tabsPrimitive } from "@bevelo/core/primitives/tabs";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

interface TabsItem {
  value: string;
  label: string;
  icon?: readonly Child[];
  content?: readonly Child[];
}

export const UiTabsElement = defineStrictElement(tabsPrimitive, {
  tag: "bevelo-tabs",
  bindings: {
    value: "text",
    defaultValue: "text",
    indicator: "boolean",
    orientation: "text",
    activationMode: "text",
    mountAllPanels: "boolean",
  },
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, options }) => {
    const items = (options.items ?? []) as readonly TabsItem[];
    const tabs = items.map((item, index) => {
      const icon = item.icon === undefined ? null : part("icon", [...item.icon], {}, { index });
      return part(
        "tab",
        icon === null ? [item.label] : [icon, item.label],
        { key: item.value },
        { index },
      );
    });
    const list = part("list", [...tabs, part("indicator")]);
    const panels = items.map((item, index) =>
      part("panel", item.content === undefined ? [] : [...item.content], {}, { index }),
    );
    return [part("root", [list, ...panels])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tabs": InstanceType<typeof UiTabsElement>;
  }
}
