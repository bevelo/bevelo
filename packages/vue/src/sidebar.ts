// The Vue adapter for `Sidebar` on the headless path: renders the aside
// landmark surface, `<nav>`, content slot, and optional description nodes.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, Fragment } from "vue";
import { isDescriptionList } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { sidebarPrimitive } from "@bevelo/core/primitives/sidebar";
import { descriptionNodes } from "./describe";
import { usePrimitive, renderPart } from "./headless";

const SIDEBAR_STRIP = ["onOpenChange"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const Sidebar = defineComponent({
  name: "Sidebar",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: true },
    label: { type: String, required: false, default: "Navigation" },
    side: { type: String, required: false, default: "left" },
    collapsible: { type: String, required: false, default: "offcanvas" },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(sidebarPrimitive, () => {
      const options: Record<string, unknown> = {
        defaultOpen: props.defaultOpen ?? true,
        label: props.label ?? "Navigation",
        side: props.side ?? "left",
        collapsible: props.collapsible ?? "offcanvas",
      };
      if (props.open !== undefined) options["open"] = props.open;
      if (attrs["onOpenChange"] !== undefined) options["onOpenChange"] = attrs["onOpenChange"];
      return options;
    });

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
          : [contentSlot, h(Fragment, { key: "descriptions" }, descriptionNodes(descriptions) as never)];
      const nav = renderPart(handle as never, "nav", { key: "nav" }, navChildren as never);
      return renderPart(handle as never, "root", stripOwnedAttrs(attrs, SIDEBAR_STRIP), nav);
    };
  },
});

export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";

/** Props for `Sidebar`. */
export type SidebarProps = InstanceType<typeof Sidebar>["$props"];
