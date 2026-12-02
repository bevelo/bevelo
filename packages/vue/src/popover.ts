// The Vue adapter for `Popover` on the headless path: the primitive owns the
// open graph; the anchored-panel binding owns positioning, presence and
// dismissal; Vue owns the elements and the portal. A press on the trigger is
// left alone: it decides whether the panel closes.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import { popoverPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const Popover = defineComponent({
  name: "Popover",
  inheritAttrs: false,
  props: {
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    modal: { type: Boolean, default: false },
    placement: { type: String, required: false },
    offset: { type: Number, required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    sideOffset: { type: Number, required: false },
    alignOffset: { type: Number, required: false },
    collisionPadding: { type: [Number, Object], required: false },
    collisionBoundary: { type: [Object, Array], required: false },
    label: { type: String, default: "" },
    anchor: { type: Function, required: false },
    // A probe returning the arrow element, the way the binding reads it.
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    children: { type: Array, required: false },
  },
  setup(props, { attrs, slots }) {
    const anchorFn = props.anchor as (() => HTMLElement | null) | undefined;
    const handle = usePrimitive(popoverPrimitive, () => ({
      open: props.open,
      defaultOpen: props.defaultOpen,
      disabled: props.disabled,
      modal: props.modal,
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
      label: props.label,
      anchor: anchorFn,
      onOpenChange: attrs["onOpenChange"],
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
      const host: Record<string, unknown> = {
        ...(attrs["ref"] === undefined ? {} : { ref: attrs["ref"] }),
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onOpenChange" || key === "ref" || key === "style") continue;
        host[key] = value;
      }
      // The content slot exists in both states, so host content keeps its
      // state across a close/open round trip; the description channel renders
      // only while the panel is showing, exactly as the React surface documents.
      const contentSlot = h("div", { key: "content", "data-slot": "content" },
        (description === undefined ? hostContent : undefined) as never);
      const described = state.showing === true && description !== undefined
        ? (descriptionNodes(description) as never)
        : null;
      const closing = h("div", { key: "panel", "data-slot": "panel-content" });
      return renderPart(
        handle as never,
        "root",
        host,
        ([contentSlot, described, closing] as never),
        { portal: true },
      );
    };
  },
});

/** Props for `Popover`. */
export type PopoverProps = InstanceType<typeof Popover>["$props"];
