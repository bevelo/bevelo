// <bevelo-tabs> — strict custom element: items are a property, while focus movement
// and indicator measurement live in Core's slot `bind` hooks via `tabsPrimitive`.
// Light-DOM children with `slot="tab-<value>"` replace that tab's content and
// children with `slot="panel-<value>"` fill its panel.
//
// @stable — follows semver.

import { tabsPrimitive } from "@bevelo/core/primitives/tabs";
import { defineStrictElement } from "../strict/element";
import type { StrictTreeChild } from "../strict/element";

interface TabsItem {
  value: string;
  label: string;
  icon?: readonly StrictTreeChild[];
  content?: readonly StrictTreeChild[];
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
  compose: ({ part, slotted, options }) => {
    const items = (options.items ?? []) as readonly TabsItem[];
    const tabs = items.map((item, index) => {
      const label = slotted("tab-" + item.value);
      if (label.length > 0) return part("tab", label, { key: item.value }, { index });
      const icon = item.icon === undefined ? null : part("icon", [...item.icon], {}, { index });
      return part(
        "tab",
        icon === null ? [item.label] : [icon, item.label],
        { key: item.value },
        { index },
      );
    });
    const list = part("list", [...tabs, part("indicator")]);
    const panels = items.map((item, index) => {
      const content = slotted("panel-" + item.value);
      return part(
        "panel",
        content.length > 0 ? content : item.content === undefined ? [] : [...item.content],
        {},
        { index },
      );
    });
    return [part("root", [list, ...panels])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-tabs": InstanceType<typeof UiTabsElement>;
  }
}
