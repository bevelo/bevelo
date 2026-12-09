// The Vue adapter for `Popover`: the primitive owns the
// open graph; the anchored-panel binding owns positioning, presence and
// dismissal; Vue owns the elements and the portal. A press on the trigger is
// left alone: it decides whether the panel closes.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import type { PropType } from "vue";
import { popoverPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { providePortalTarget } from "./portal";
import { descriptionNodes, isDescriptionList } from "./describe";
import type { Child, PositionAnchor } from "@bevelo/core";
import { vueOptions } from "./options";
import type { PrimitivePopoverApi } from "@bevelo/core/primitives/popover";
import { controllerProp, createOverlayController, useOverlayController } from "./overlay-controller";

/**
 * A controller for `Popover`'s `controller` prop and its `v-overlay-trigger`
 * triggers: the panel follows whichever trigger opened it, and the default slot
 * receives that trigger's `{ payload, close }`.
 */
export const createPopoverController = createOverlayController;

const schema = vueOptions(popoverPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const Popover = defineComponent({
  name: "Popover",
  inheritAttrs: false,
  props: {
    ...schema.props,
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, default: false },
    modal: { type: [Boolean, String] as PropType<boolean | "trap-focus">, default: false },
    placement: { type: String, required: false },
    offset: { type: [Number, Function], required: false },
    side: { type: String, required: false },
    align: { type: String, required: false },
    alignOffset: { type: [Number, Function], required: false },
    padding: { type: [Number, Object], required: false },
    boundary: { type: [Object, Array], required: false },
    label: { type: String, default: "" },
    anchor: { type: [Function, Object, String], required: false },
    // A probe returning the arrow element, the way the binding reads it.
    arrow: { type: Function, required: false },
    arrowPadding: { type: Number, required: false },
    container: { type: [Object, Function], required: false },
    children: { type: Array, required: false },
    controller: controllerProp,
  },
  emits: { ...schema.emits, payloadChange: (_payload: unknown) => true },
  setup(props, { attrs, slots, emit, expose }) {
    const anchorInput = props.anchor as PositionAnchor | undefined;
    const readAnchor = () => typeof anchorInput === "function" ? anchorInput() : anchorInput;
    let api: PrimitivePopoverApi | undefined;
    const overlay = useOverlayController(props.controller, {
      isOpen: () => api?.isOpen() ?? false,
      request: (open) => {
        if (open) api?.open();
        else api?.close();
      },
      payloadChanged: (payload) => emit("payloadChange", payload),
    });
    const anchor =
      props.controller === undefined
        ? anchorInput
        : () => {
            const current = overlay.anchor.value;
            if (current !== null && current !== undefined) {
              return typeof current === "function" ? current() ?? null : current;
            }
            return readAnchor() ?? null;
          };
    const handle = usePrimitive(popoverPrimitive, overlay.bind(schema.bind(props, () => ({
      anchor,
    }))));
    api = handle.api;
    overlay.connection.attach();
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
      const slotContent = slots.default?.(overlay.slotProps());
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      const host: Record<string, unknown> = {
        ...(attrs["ref"] === undefined ? {} : { ref: attrs["ref"] }),
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref" || key === "style") continue;
        host[key] = value;
      }
      // The content slot exists in both states, so host content keeps its
      // state across a close/open round trip; the description channel renders
      // only while the panel is showing, exactly as the React surface documents.
      const contentSlot = h("div", { key: "content", "data-slot": "content" },
        (description === undefined ? hostContent : undefined));
      const described = state.showing === true && description !== undefined
        ? (descriptionNodes(description))
        : null;
      const closing = h("div", { key: "panel", "data-slot": "panel-content" });
      return renderPart(
        handle,
        "root",
        host,
        ([contentSlot, described, closing]),
        { portal: true },
      );
    };
  },
});

/** Props for `Popover`. */
export type PopoverProps = InstanceType<typeof Popover>["$props"];
