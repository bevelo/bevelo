// The Vue adapter for `HoverCard`: the primitive owns the
// delay machine; the anchored-panel binding owns positioning and presence; Vue
// owns the elements. The content renders only while the card is showing.
//
// @stable — follows semver.

import { defineComponent, onBeforeUnmount, toRaw } from "vue";
import type { PropType } from "vue";
import { hoverCardPrimitive } from "@bevelo/core";
import { hoverCapability } from "@bevelo/dom";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child } from "@bevelo/core";
import { vueOptions } from "./options";
import type { PrimitiveHoverCardApi } from "@bevelo/core/primitives/hover-card";

/** A host's handle on a mounted `HoverCard`: `api` (`show`, `hide`, `close`, ...) is set while it is mounted. */
export interface HoverCardController {
  api?: PrimitiveHoverCardApi;
}

/** A controller to pass as `HoverCard`'s `controller` prop. */
export function createHoverCardController(): HoverCardController {
  return {};
}

const schema = vueOptions(hoverCardPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const HoverCard = defineComponent({
  name: "HoverCard",
  inheritAttrs: false,
  props: {
    ...schema.props,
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
    alignOffset: { type: Number, required: false },
    padding: { type: [Number, Object], required: false },
    boundary: { type: [Object, Array], required: false },
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    children: { type: Array, required: false },
    controller: { type: Object as PropType<HoverCardController>, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const anchorFn = props.anchor as (() => HTMLElement | null) | undefined;
    const handle = usePrimitive(hoverCardPrimitive, schema.bind(props, () => ({
      anchor: anchorFn,
      canHover: props.canHover ?? hoverCapability,
    })));
    const api = handle.api;
    const controller = toRaw(props.controller);
    if (controller !== undefined) controller.api = api;
    onBeforeUnmount(() => {
      if (controller?.api === api) delete controller.api;
    });
    expose({ api });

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
      const content = description !== undefined ? (descriptionNodes(description)) : hostContent;
      const host: Record<string, unknown> = {
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref" || key === "style") continue;
        host[key] = value;
      }
      return renderPart(
        handle,
        "root",
        host,
        state.showing === true ? (content) : undefined,
        { portal: true },
      );
    };
  },
});

/** Props for `HoverCard`. */
export type HoverCardProps = InstanceType<typeof HoverCard>["$props"];
