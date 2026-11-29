// The Vue adapter for `ColorPicker` on the headless path (whole mode): the
// primitive owns the color math and the pad sessions (its drag probes injected
// from @ui-kit/dom); the anchored panel owns positioning, dismissal and focus;
// Vue owns the trigger/panel arrangement and the preset swatches.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, ref, watchPostEffect, onBeforeUnmount } from "vue";
import { colorPickerPrimitive, createAnchoredPanel } from "@ui-kit/core";
import type { AnchoredPanel } from "@ui-kit/core";
import { startPadSession } from "@ui-kit/dom";
import { usePrimitive, renderPart } from "./headless";
import type { VNodeChild } from "vue";

const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

export const ColorPicker = defineComponent({
  name: "ColorPicker",
  inheritAttrs: false,
  props: {
    value: { type: String, required: false },
    defaultValue: { type: String, required: false },
    format: { type: String, required: false },
    disabled: { type: Boolean, default: false },
    label: { type: String, default: "" },
    presets: { type: Array, required: false },
    id: { type: String, required: false },
  },
  setup(props, { attrs, slots }) {
    const handle = usePrimitive(colorPickerPrimitive, () => ({
      value: props.value,
      defaultValue: props.defaultValue,
      format: props.format,
      disabled: props.disabled,
      label: props.label,
      presets: props.presets,
      startPadSession,
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    const api = handle.api as unknown as {
      isOpen(): boolean;
      close(): void;
    };

    const panelNode = ref<HTMLElement | null>(null);
    const triggerNode = ref<HTMLElement | null>(null);
    const panelBinding: AnchoredPanel = createAnchoredPanel({
      isOpen: () => api.isOpen(),
      dismiss: (reason, event) => {
        const trigger = triggerNode.value;
        // A press on the trigger is the trigger's own toggle, not an outside
        // press: swallowing it here keeps the panel from closing twice.
        if (
          reason === "outside-press" &&
          trigger !== null &&
          event.target instanceof Node &&
          trigger.contains(event.target)
        ) {
          return false;
        }
        api.close();
        return true;
      },
    });
    watchPostEffect(() => {
      void handle.revision.value;
      panelBinding.sync(panelNode.value, {
        anchor: triggerNode.value ?? undefined,
        placement: "bottom-start",
        focusOnOpen: true,
      });
    });
    onBeforeUnmount(() => {
      panelBinding.dispose();
    });

    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { open?: boolean };
      const open = state.open === true;
      const colors = (props.presets as readonly string[] | undefined) ?? [];

      const triggerSwatch = renderPart(handle as never, "trigger-swatch", { key: "trigger-swatch" });
      const partState = (handle.part("value") as { state?: { text?: string } } | undefined)?.state;
      const valueNode = renderPart(handle as never, "value", { key: "value" }, partState?.text ?? "");
      const trigger = renderPart(handle as never, "trigger", {
        key: "trigger",
        ref: (node: unknown) => {
          triggerNode.value = node instanceof HTMLElement ? node : null;
        },
      }, [triggerSwatch as never]);
      const areaThumb = renderPart(handle as never, "area-thumb", { key: "area-thumb" });
      const area = renderPart(handle as never, "area", { key: "area" }, [areaThumb as never]);
      const sliderThumb = renderPart(handle as never, "slider-thumb", { key: "slider-thumb" });
      const slider = renderPart(handle as never, "slider", { key: "slider" }, [sliderThumb as never]);
      const input = renderPart(handle as never, "input", { key: "input" });
      const preview = renderPart(handle as never, "preview", { key: "preview" });
      const slotContent = slots.default?.();
      const panelContent = renderPart(handle as never, "panel-content", { key: "panel-content" }, slotContent as never);
      const swatchItems: VNodeChild[] = colors.map((preset, index) =>
        renderPart(handle as never, "swatch-item", { key: preset + ":" + String(index) }, undefined, { index }) as never,
      );
      const swatches = renderPart(handle as never, "swatches", { key: "swatches" }, swatchItems as never);

      const body = open
        ? h("div", { key: "body" }, [area, slider, input, swatches, preview] as never)
        : null;
      const panel = renderPart(handle as never, "panel", {
        key: "panel",
        ref: (node: unknown) => {
          panelNode.value = node instanceof HTMLElement ? node : null;
        },
        style: { ...BASE_STYLE },
      }, [h(Fragment, null, [body, panelContent] as never)], { portal: true });

      const row = renderPart(handle as never, "row", { key: "row" }, [
        h(Fragment, null, [trigger, valueNode] as never),
      ]);
      return renderPart(handle as never, "root", attrs, [
        h(Fragment, null, [row, panel] as never),
      ]);
    };
  },
});

/** Props for `ColorPicker`. */
export type ColorPickerProps = InstanceType<typeof ColorPicker>["$props"];
