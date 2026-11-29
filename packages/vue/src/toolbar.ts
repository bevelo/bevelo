// The Vue adapter for `Toolbar` on the headless path: the primitive owns the
// roving tab stop; the core registry tracks the nodes; Vue owns the elements.
// Items are scope-addressed by value, and a group's children recurse.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { toolbarPrimitive } from "@ui-kit/core";
import type { ToolbarItem } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { useRovingFocus } from "./roving-focus";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";

function partNameOf(item: ToolbarItem): string {
  // The button is the default spelling, as the primitive documents.
  return item.kind ?? "button";
}

export const Toolbar = defineComponent({
  name: "Toolbar",
  inheritAttrs: false,
  props: {
    orientation: { type: String, required: false },
    disabled: { type: Boolean, required: false },
    label: { type: String, required: false },
    items: { type: Array, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(toolbarPrimitive, () => ({
      orientation: props.orientation,
      disabled: props.disabled,
      label: props.label,
      items: props.items,
      onClick: attrs["onClick"],
      onAction: attrs["onAction"],
    }));
    const roving = useRovingFocus(
      () => (handle.state as { focusRequest?: number }).focusRequest ?? 0,
      () => (handle.state as { activeValue?: string }).activeValue ?? "",
    );

    const renderItem = (item: ToolbarItem): VNodeChild => {
      const kind = partNameOf(item);
      const rovingItem = kind === "button" || kind === "link" || kind === "input";
      let children: VNodeChild;
      if (item.kind === "group") {
        children = item.items.map((child) => renderItem(child)) as never;
      } else if (item.kind === "separator" || item.kind === "input") {
        children = undefined;
      } else {
        children = descriptionNodes([...(item.icon ?? []), item.label] as never) as never;
      }
      const host: Record<string, unknown> = { key: item.value };
      if (rovingItem) {
        host["ref"] = roving.refFor(item.value);
      }
      return renderPart(handle as never, kind, host, children, { scope: item.value });
    };

    return () => {
      const entries = ((props.items ?? []) as readonly ToolbarItem[]).map((item) => renderItem(item));
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onClick" || key === "onAction") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, entries as never);
    };
  },
});

/** Props for `Toolbar`. */
export type ToolbarProps = InstanceType<typeof Toolbar>["$props"];
