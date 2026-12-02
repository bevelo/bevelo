// The Vue adapter for `Tooltip` on the headless path: the primitive owns the
// delay machine and the open graph; the anchored-panel binding owns positioning
// and presence; Vue owns the elements. The content slot renders in both states
// so a portal target exists before the tooltip ever opens.
//
// @stable — follows semver.

import { defineComponent } from "vue";
import { tooltipPrimitive } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const Tooltip = defineComponent({
  name: "Tooltip",
  inheritAttrs: false,
  props: {
    label: { type: String, default: "" },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    delayDuration: { type: Number, required: false },
    closeDelay: { type: Number, required: false },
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
    id: { type: String, required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const anchorFn = props.anchor as (() => HTMLElement | null) | undefined;
    const handle = usePrimitive(tooltipPrimitive, () => ({
      label: props.label,
      open: props.open,
      defaultOpen: props.defaultOpen,
      delayDuration: props.delayDuration,
      closeDelay: props.closeDelay,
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
      id: props.id,
      onOpenChange: attrs["onOpenChange"],
      canHover: hoverCapability,
    }));

    const containerElement =
      typeof props.container === "function" ? (props.container as () => HTMLElement)() : (props.container as HTMLElement | undefined);
    if (containerElement !== undefined) {
      providePortalTarget(containerElement);
    }

    return () => {
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.();
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      // The description channel renders after the slot; the label is its
      // fallback. Both can be present at once.
      const text = description !== undefined && description.length > 0
        ? (descriptionNodes(description) as never)
        : props.label === ""
          ? undefined
          : props.label;
      const slot = renderPart(handle as never, "content", { key: "content" }, hostContent as never);
      const host: Record<string, unknown> = {
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange" || key === "ref" || key === "style") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [slot, text] as never, { portal: true });
    };
  },
});

/** Props for `Tooltip`. */
export type TooltipProps = InstanceType<typeof Tooltip>["$props"];
