// The Vue adapter for `NavigationMenu`: the primitive
// owns the open machine and hover intent; core's slot bindings own the surface
// (viewport geometry, the indicator, focus); Vue owns the tree's rendering.
// Closed panels stay mounted (and hidden) so aria-controls resolves. The
// `item` and `panel` scoped slots render a trigger's and the open panel's
// content as the host's own markup.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { navigationMenuPrimitive } from "@bevelo/core";
import type { NavigationMenuItem, PrimitiveNavigationMenuApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import type { Child } from "@bevelo/core";
import type { SlotsType, VNodeChild } from "vue";
import { vueOptions } from "./options";
import { placementProps, usePlacement } from "./placement";

const schema = vueOptions(navigationMenuPrimitive, {
  modelValue: ["openId", "onOpenChange"],
  openId: ["openId", "onOpenChange"],
});

const EMPTY_ITEMS: readonly NavigationMenuItem[] = [];

/** One section, as the `item` and `panel` slots receive it. */
export interface NavigationMenuItemState {
  readonly item: NavigationMenuItem;
  readonly open: boolean;
}

export const NavigationMenu = defineComponent({
  name: "NavigationMenu",
  inheritAttrs: false,
  props: {
    ...schema.props,
    ...placementProps,
    items: { type: Array, required: false },
    orientation: { type: String, default: "horizontal" },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    label: { type: String, default: "Navigation" },
    openId: { type: String, required: false },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function, required: false },
    id: { type: String, required: false },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    /** A trigger's content; the item's label when left out. */
    item?: (state: NavigationMenuItemState) => VNodeChild;
    /** The open panel's content; the item's `content` list when left out. */
    panel?: (state: NavigationMenuItemState) => VNodeChild;
  }>,
  setup(props, { attrs, slots, expose }) {
    const resolved = usePlacement(props, "bottom-start", 8);

    const handle = usePrimitive(navigationMenuPrimitive, schema.bind(props, () => ({
      items: (props.items as readonly NavigationMenuItem[] | undefined) ?? EMPTY_ITEMS,
      // A thunk, not the object: the kernel's payload diff exempts function
      // identities, and a fresh object would resynchronize state every pass.
      position: () => ({
        placement: resolved.value.placement,
        offset: resolved.value.offset ?? 8,
        alignOffset: props.alignOffset,
        padding: resolved.value.padding,
        boundary: resolved.value.boundary,
        arrow: props.arrow,
        arrowPadding: props.arrowPadding,
      }),
    })));
    const api = handle.api as PrimitiveNavigationMenuApi;
    // The template ref's `api`: `open`, `close`, `visibleOpenId` and the rest.
    expose({ api });

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      void handle.revision.value;
      const items = (props.items as readonly NavigationMenuItem[] | undefined) ?? EMPTY_ITEMS;
      const open = api.visibleOpenId();

      const rows = items.map((item, index) => {
        const trigger = renderPart(handle, "trigger", {
          key: `${item.id}-trigger`,
        }, slots.item?.({ item, open: item.id === open }) ?? item.label, { index });
        return renderPart(handle, "item", { key: "item:" + item.id }, [trigger], { index });
      });

      const panelNodes = items.map((item, index) =>
        renderPart(handle, "panel", {
          key: "panel:" + item.id,
        }, item.id === open
          ? (slots.panel?.({ item, open: true }) ?? descriptionNodes(item.content as readonly Child[]))
          : undefined, { index }),
      );

      const list = renderPart(handle, "list", { key: "list" }, rows);
      const indicator = renderPart(handle, "indicator", {
        key: "indicator",
      });
      const viewport = renderPart(handle, "viewport", {
        key: "viewport",
      }, [h(Fragment, null, panelNodes)]);

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h(Fragment, null, [list, indicator, viewport]),
      ]);
    };
  },
});

/** Props for `NavigationMenu`. */
export type NavigationMenuProps = InstanceType<typeof NavigationMenu>["$props"];
