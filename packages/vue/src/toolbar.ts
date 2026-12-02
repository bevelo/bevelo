// The Vue adapter for `Toolbar`: the primitive owns the
// roving tab stop; the core registry tracks the nodes; Vue owns the elements.
// Items are scope-addressed by value, and a group's children recurse.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { toolbarPrimitive } from "@bevelo/core";
import type { PrimitiveToolbarApi, ToolbarItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNodes } from "./describe";
import type { VNodeChild } from "vue";
import { vueOptions } from "./options";

const schema = vueOptions(toolbarPrimitive);

/** A toolbar's imperative handle: the primitive's api plus `focus()`. */
export type ToolbarApi = PrimitiveToolbarApi & {
  /** Moves focus to the entry that holds the tab stop. */
  focus(): void;
};

function partNameOf(item: ToolbarItem): string {
  // The button is the default spelling, as the primitive documents.
  return item.kind ?? "button";
}

export const Toolbar = defineComponent({
  name: "Toolbar",
  inheritAttrs: false,
  props: {
    ...schema.props,
    orientation: { type: String, required: false },
    disabled: { type: Boolean, required: false },
    label: { type: String, required: false },
    items: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(toolbarPrimitive, schema.bind(props));
    const primitiveApi = handle.api as PrimitiveToolbarApi;
    const api: ToolbarApi = {
      get activeValue() {
        return primitiveApi.activeValue;
      },
      focusItem: (value) => primitiveApi.focusItem(value),
      trackFocus: (value) => primitiveApi.trackFocus(value),
      focus: () => primitiveApi.focusItem(primitiveApi.activeValue),
    };
    expose({ api });
    const renderItem = (item: ToolbarItem): VNodeChild => {
      const kind = partNameOf(item);
      let children: VNodeChild;
      if (item.kind === "group") {
        children = item.items.map((child) => renderItem(child));
      } else if (item.kind === "separator" || item.kind === "input") {
        children = undefined;
      } else {
        children = descriptionNodes([...(item.icon ?? []), item.label]);
      }
      const host: Record<string, unknown> = { key: item.value };
      return renderPart(handle, kind, host, children, { scope: item.value });
    };

    return () => {
      const entries = ((props.items ?? []) as readonly ToolbarItem[]).map((item) => renderItem(item));
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, entries);
    };
  },
});

/** Props for `Toolbar`. */
export type ToolbarProps = InstanceType<typeof Toolbar>["$props"];
