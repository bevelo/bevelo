// The Vue adapter for `Tabs` on the headless path: Core owns selection,
// roving focus movement, and indicator box measurement; Vue owns the elements.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { tabsPrimitive } from "@bevelo/core";
import type { PrimitiveTabsItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";

const NO_ITEMS: readonly PrimitiveTabsItem[] = [];

export const Tabs = defineComponent({
  name: "Tabs",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    orientation: { type: String, required: false },
    activationMode: { type: String, required: false },
    mountAllPanels: { type: Boolean, required: false },
    disabled: { type: Boolean, required: false },
    items: { type: Array, required: false },
    id: { type: String, required: false },
    label: { type: String, required: false },
    indicator: { type: Boolean, required: false },
  },
  setup(props, { attrs }) {
    const items = (): readonly PrimitiveTabsItem[] => (props.items as readonly PrimitiveTabsItem[] | undefined) ?? NO_ITEMS;
    const handle = usePrimitive(tabsPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue ?? "",
      orientation: props.orientation ?? "horizontal",
      activationMode: props.activationMode ?? "automatic",
      mountAllPanels: props.mountAllPanels !== false,
      disabled: props.disabled === true,
      items: items(),
      id: props.id,
      label: props.label ?? "",
      indicator: props.indicator === true,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));

    return () => {
      void handle.revision.value;
      const now = items();
      const tabs = now.map((item, index) => {
        const icon = item.icon === undefined
          ? null
          : renderPart(handle as never, "icon", { key: `${item.value}-icon` }, descriptionNodes(item.icon) as never, { index });
        return renderPart(handle as never, "tab", {
          key: item.value,
        }, icon === null ? item.label : [h(Fragment, null, [icon, item.label] as never)], { index });
      });
      const indicator = renderPart(handle as never, "indicator", {
        key: "indicator",
      });
      const list = renderPart(handle as never, "list", {
        key: "list",
      }, [h(Fragment, null, [...(tabs as never[]), indicator] as never)]);
      const panels = now.map((item, index) =>
        renderPart(handle as never, "panel", { key: "panel:" + item.value },
          item.content === undefined ? undefined : (descriptionNodes(item.content) as never), { index }),
      );

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onValueChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [list, ...(panels as never[])] as never),
      ]);
    };
  },
});

/** Props for `Tabs`. */
export type TabsProps = InstanceType<typeof Tabs>["$props"];
