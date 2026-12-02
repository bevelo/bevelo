// The Vue adapter for `Sidebar`: renders the aside
// landmark surface, `<nav>`, content slot, and optional description nodes.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { isDescriptionList } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
import type { PrimitiveSidebarApi } from "@bevelo/core/primitives/sidebar";
import { descriptionNodes } from "./describe";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(sidebarPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

export const Sidebar = defineComponent({
  name: "Sidebar",
  inheritAttrs: false,
  props: {
    ...schema.props,
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: true },
    label: { type: String, required: false, default: "Navigation" },
    side: { type: String, required: false, default: "left" },
    collapsible: { type: String, required: false, default: "offcanvas" },
    children: { type: Array, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(sidebarPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = {
        defaultOpen: props.defaultOpen ?? true,
        label: props.label ?? "Navigation",
        side: props.side ?? "left",
        collapsible: props.collapsible ?? "offcanvas",
      };
      if (props.open !== undefined) options["open"] = props.open;
      return options;
    }));
    // A template ref reaches `open()`, `close()`, `toggle()` and `isOpen()`, for
    // a toggle that lives outside the shell.
    expose({ api: handle.api as unknown as PrimitiveSidebarApi });

    return () => {
      void handle.revision.value;
      const given = props.children as readonly Child[] | undefined;
      const descriptions = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent =
        descriptions === undefined && slotContent !== undefined && slotContent.length > 0
          ? slotContent
          : undefined;
      const contentSlot = h("div", { key: "slot", "data-slot": "content" }, hostContent);
      const navChildren =
        descriptions === undefined
          ? [contentSlot]
          : [contentSlot, h(Fragment, { key: "descriptions" }, descriptionNodes(descriptions))];
      const nav = renderPart(handle, "nav", { key: "nav" }, navChildren);
      return renderPart(handle, "root", { ...attrs }, nav);
    };
  },
});

export { SidebarRootPart, SidebarSurfacePart, SidebarNavPart } from "./sidebar-parts";

/** Props for `Sidebar`. */
export type SidebarProps = InstanceType<typeof Sidebar>["$props"];
