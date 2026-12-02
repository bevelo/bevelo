// The Vue adapter for `HoverCard` on the headless path: the primitive owns the
// delay machine; the anchored-panel binding owns positioning and presence; Vue
// owns the elements. The content renders only while the card is showing.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { hoverCardPrimitive } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const HoverCard = defineComponent({
  name: "HoverCard",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    openDelay: { type: Number, required: false },
    closeDelay: { type: Number, required: false },
    label: { type: String, default: "" },
    anchor: { type: Function, required: false },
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
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const anchorFn = props.anchor as (() => HTMLElement | null) | undefined;
    const handle = usePrimitive(hoverCardPrimitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      openDelay: props.openDelay,
      closeDelay: props.closeDelay,
      label: props.label,
      anchor: anchorFn,
      placement: props.placement,
      side: props.side,
      align: props.align,
      offset: props.offset,
      sideOffset: props.sideOffset,
      alignOffset: props.alignOffset,
      collisionPadding: props.collisionPadding,
      collisionBoundary: props.collisionBoundary,
      arrow: props.arrow,
      arrowPadding: props.arrowPadding,
      onOpenChange: attrs["onOpenChange"],
      canHover: hoverCapability,
    }));

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      const state = handle.state as { showing?: boolean };
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      const content = description !== undefined ? (descriptionNodes(description) as never) : hostContent;
      const host: Record<string, unknown> = {
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange" || key === "ref" || key === "style") continue;
        host[key] = value;
      }
      return renderPart(
        handle as never,
        "root",
        host,
        state.showing === true ? (content as never) : undefined,
        { portal: true },
      );
    };
  },
});

/** Props for `HoverCard`. */
export type HoverCardProps = InstanceType<typeof HoverCard>["$props"];
