// The Vue adapter for `ContextMenu`: composes
// `contextMenuPrimitive` (point and anchor) with `Menu` (panel), connected
// through `api.attach()`.
//
// @stable — follows semver.

import type { PropType } from "vue";
import { defineComponent, h, onBeforeUnmount, shallowRef, watch } from "vue";
import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
import type { PrimitiveContextMenuApi } from "@bevelo/core/primitives/context-menu";
import type { PrimitiveMenuApi, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
import type { PopupPlacement, Schedule } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { Menu } from "./menu";
import { vueOptions } from "./options";
import { compactProps } from "./vue-helpers";

const schema = vueOptions(contextMenuPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

export const ContextMenu = defineComponent({
  name: "ContextMenu",
  inheritAttrs: false,
  props: {
    ...schema.props,
    x: { type: Number, required: false },
    y: { type: Number, required: false },
    items: { type: Array, required: false },
    label: { type: String, required: false },
    placement: { type: String as PropType<PopupPlacement>, required: false },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    closeOnSelect: { type: Boolean, required: false, default: undefined },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function as PropType<Schedule>, required: false },
    controller: { type: Object, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose, emit }) {
    const handle = usePrimitive(contextMenuPrimitive, schema.bind(props, () => {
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
    }));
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
      emit("openChange", next);
      emit("update:open", next);
      emit("update:modelValue", next);
    };

    return () => {
      void handle.revision.value;
      const anchorPart = renderPart(handle, "anchor", {
        key: "anchor",
        ref: (el: unknown) => {
          anchorEl.value = el instanceof HTMLElement ? el : null;
        },
      });
      const hostPart = renderPart(handle, "host", { key: "host" });
      const menuVNode = h(Menu, compactProps({
        key: "menu",
        controller: menuController,
        anchor: anchorGetter,
        items: props.items,
        label: props.label,
        placement: props.placement,
        open: props.open,
        defaultOpen: props.defaultOpen,
        onSelect: (id: string) => emit("select", id),
        closeOnSelect: props.closeOnSelect,
        hoverDelay: props.hoverDelay,
        schedule: props.schedule,
        onOpenChange: handleOpenChange,
      }));
      return renderPart(
        handle,
        "root",
        { ...attrs },
        [anchorPart, hostPart, menuVNode],
      );
    };
  },
});

export { ContextMenuRootPart, ContextMenuAnchorPart } from "./context-menu-parts";

/** Props for `ContextMenu`. */
export type ContextMenuProps = InstanceType<typeof ContextMenu>["$props"];
