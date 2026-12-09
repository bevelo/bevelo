// The Vue adapter for `Tooltip`: the primitive owns the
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
import type { Child, PositionAnchor } from "@bevelo/core";
import { vueOptions } from "./options";
import type { PrimitiveTooltipApi } from "@bevelo/core/primitives/tooltip";
import { controllerProp, createOverlayController, useOverlayController } from "./overlay-controller";

/**
 * A controller shared by one `Tooltip` and any number of
 * `v-overlay-trigger="{ controller, payload, mode: 'hover' }"` triggers: the
 * bubble follows the hovered trigger and the default slot receives its
 * `{ payload }`.
 */
export const createTooltipController = createOverlayController;

const schema = vueOptions(tooltipPrimitive, {
  modelValue: ["open", "onOpenChange"],
  open: ["open", "onOpenChange"],
});

const BASE_STYLE = { position: "fixed", left: "0", top: "0", margin: "0" } as const;

export const Tooltip = defineComponent({
  name: "Tooltip",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, default: "" },
    open: { type: Boolean, required: false, default: undefined },
    defaultOpen: { type: Boolean, required: false, default: undefined },
    delayDuration: { type: Number, required: false },
    closeDelay: { type: Number, required: false },
    anchor: { type: [Function, Object, String], required: false },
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
    id: { type: String, required: false },
    children: { type: Array, required: false },
    controller: controllerProp,
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const anchorInput = props.anchor as PositionAnchor | undefined;
    const readAnchor = () => typeof anchorInput === "function" ? anchorInput() : anchorInput;
    let api: PrimitiveTooltipApi | undefined;
    const overlay = useOverlayController(props.controller, {
      isOpen: () => api?.isOpen() ?? false,
      request: (open) => {
        if (open) api?.show();
        else api?.hide();
      },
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
    const handle = usePrimitive(tooltipPrimitive, overlay.bind(schema.bind(props, () => ({
      anchor,
      canHover: props.canHover ?? hoverCapability,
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
      const given = props.children as readonly Child[] | undefined;
      const description = isDescriptionList(given) ? given : undefined;
      const slotContent = slots.default?.(overlay.slotProps());
      const hostContent = description === undefined && slotContent !== undefined && slotContent.length > 0
        ? slotContent
        : undefined;
      // The description channel renders after the slot; the label is its
      // fallback. Both can be present at once.
      const text = description !== undefined && description.length > 0
        ? (descriptionNodes(description))
        : props.label === ""
          ? undefined
          : props.label;
      const slot = renderPart(handle, "content", { key: "content" }, hostContent);
      const host: Record<string, unknown> = {
        style: { ...BASE_STYLE, ...((attrs["style"] as Record<string, unknown>) ?? {}) },
      };
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "ref" || key === "style") continue;
        host[key] = value;
      }
      return renderPart(handle, "root", host, [slot, text], { portal: true });
    };
  },
});

/** Props for `Tooltip`. */
export type TooltipProps = InstanceType<typeof Tooltip>["$props"];
