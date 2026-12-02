// The Vue adapter for `NavigationMenu` on the headless path: the primitive
// owns the open machine and hover intent; core's slot bindings own the surface
// (viewport geometry, the indicator, focus); Vue owns the tree's rendering.
// Closed panels stay mounted (and hidden) so aria-controls resolves.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, computed } from "vue";
import { navigationMenuPrimitive, resolvePlacement } from "@bevelo/core";
import type { NavigationMenuItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes } from "./describe";
import type { Child } from "@bevelo/core";

const EMPTY_ITEMS: readonly NavigationMenuItem[] = [];

export const NavigationMenu = defineComponent({
  name: "NavigationMenu",
  inheritAttrs: false,
  props: {
    items: { type: Array, required: false },
    orientation: { type: String, default: "horizontal" },
    placement: { type: String, required: false },
    offset: { type: Number, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    label: { type: String, default: "Navigation" },
    openId: { type: String, required: false },
    hoverDelay: { type: Number, required: false },
    schedule: { type: Function, required: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const resolved = computed(() =>
      resolvePlacement({
        placement: props.placement as never,
        side: props.side as never,
        align: props.align as never,
        offset: props.offset,
        sideOffset: props.sideOffset,
        alignOffset: props.alignOffset,
        collisionPadding: props.collisionPadding as never,
        collisionBoundary: props.collisionBoundary as never,
        defaultPlacement: "bottom-start",
        defaultOffset: 8,
      }),
    );

    const handle = usePrimitive(navigationMenuPrimitive, () => ({
      items: (props.items as readonly NavigationMenuItem[] | undefined) ?? EMPTY_ITEMS,
      orientation: props.orientation,
      label: props.label,
      openId: props.openId,
      onOpenChange: attrs["onOpenChange"],
      hoverDelay: props.hoverDelay,
      schedule: props.schedule,
      id: props.id,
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
    }));
    const api = handle.api as { visibleOpenId(): string | undefined };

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
        const trigger = renderPart(handle as never, "trigger", {
          key: `${item.id}-trigger`,
        }, item.label, { index });
        return renderPart(handle as never, "item", { key: "item:" + item.id }, [trigger], { index });
      });

      const panelNodes = items.map((item, index) =>
        renderPart(handle as never, "panel", {
          key: "panel:" + item.id,
        }, item.id === open ? (descriptionNodes(item.content as readonly Child[]) as never) : undefined, { index }),
      );

      const list = renderPart(handle as never, "list", { key: "list" }, rows as never);
      const indicator = renderPart(handle as never, "indicator", {
        key: "indicator",
      });
      const viewport = renderPart(handle as never, "viewport", {
        key: "viewport",
      }, [h(Fragment, null, panelNodes as never)]);

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, [list, indicator, viewport] as never),
      ]);
    };
  },
});

/** Props for `NavigationMenu`. */
export type NavigationMenuProps = InstanceType<typeof NavigationMenu>["$props"];
