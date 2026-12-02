// The Vue adapter for `ContextMenu` on the headless path: composes
// `contextMenuPrimitive` (point and anchor) with `Menu` (panel), connected
// through `api.attach()`.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent, h, onBeforeUnmount, shallowRef, watch } from "vue";
import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
import type { PrimitiveContextMenuApi } from "@bevelo/core/primitives/context-menu";
import type { PrimitiveMenuApi, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
import { usePrimitive, renderPart } from "./headless";
import { Menu } from "./menu";

const CONTEXT_MENU_STRIP = ["onOpenChange", "onSelect", "ref"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const ContextMenu = defineComponent({
  name: "ContextMenu",
  inheritAttrs: false,
  props: {
    x: { type: Number, required: false },
    y: { type: Number, required: false },
    items: { type: Array, required: false },
    label: { type: String, required: false },
    placement: { type: String, required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    closeOnSelect: { type: Boolean, required: false, default: undefined },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function, required: false },
    controller: { type: Object, required: false },
  },
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(contextMenuPrimitive, () => {
      const options: Record<string, unknown> = {};
      if (props.x !== undefined) options["x"] = props.x;
      if (props.y !== undefined) options["y"] = props.y;
      if (props.items !== undefined) options["items"] = props.items;
      if (props.label !== undefined) options["label"] = props.label;
      if (props.placement !== undefined) options["placement"] = props.placement;
      if (props.open !== undefined) options["open"] = props.open;
      if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
      if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
      if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
      if (props.schedule !== undefined) options["schedule"] = props.schedule;
      return options;
    });
    const api = handle.api as unknown as PrimitiveContextMenuApi;

    const anchorEl = shallowRef<HTMLElement | null>(null);
    const menuController: { api?: PrimitiveMenuApi } = {};

    const detach = api.attach({
      open: (reason?: PrimitiveMenuOpenReason) => {
        menuController.api?.open(reason);
      },
      close: () => {
        menuController.api?.close();
      },
      isOpen: () => menuController.api?.isOpen() ?? false,
    });

    watch(
      [() => props.x, () => props.y],
      ([x, y]) => {
        if (x !== undefined || y !== undefined) {
          api.setPoint(x ?? 0, y ?? 0);
        }
      },
      { immediate: true },
    );

    const controller = props.controller as { api?: PrimitiveContextMenuApi } | undefined;
    if (controller !== undefined) {
      controller.api = api;
    }
    onBeforeUnmount(() => {
      detach();
      if (controller !== undefined) {
        delete controller.api;
      }
    });
    expose({ api });

    const anchorGetter = (): Element | undefined => {
      void handle.revision.value;
      return anchorEl.value ?? undefined;
    };

    const handleOpenChange = (next: boolean): void => {
      api.setOpen(next);
      const listener = attrs["onOpenChange"];
      if (typeof listener === "function") {
        (listener as (open: boolean) => void)(next);
      }
    };

    return () => {
      void handle.revision.value;
      const anchorPart = renderPart(handle as never, "anchor", {
        key: "anchor",
        ref: (el: unknown) => {
          anchorEl.value = el instanceof HTMLElement ? el : null;
        },
      });
      const hostPart = renderPart(handle as never, "host", { key: "host" });
      const menuVNode = h(Menu, {
        key: "menu",
        controller: menuController,
        anchor: anchorGetter,
        items: props.items,
        label: props.label,
        placement: props.placement,
        open: props.open,
        defaultOpen: props.defaultOpen,
        onSelect: attrs["onSelect"],
        closeOnSelect: props.closeOnSelect,
        hoverDelay: props.hoverDelay,
        schedule: props.schedule as (() => void) | undefined,
        onOpenChange: handleOpenChange,
      } as never);
      return renderPart(
        handle as never,
        "root",
        stripOwnedAttrs(attrs, CONTEXT_MENU_STRIP),
        [anchorPart, hostPart, menuVNode] as never,
      );
    };
  },
});

export { ContextMenuRoot, ContextMenuAnchor } from "./context-menu-parts";

/** Props for `ContextMenu`. */
export type ContextMenuProps = InstanceType<typeof ContextMenu>["$props"];
