// The Vue adapter for `ColorPicker` on the headless path (whole mode): the
// primitive owns the color math and the pad sessions (its drag probes injected
// from @bevelo/dom); the anchored panel owns positioning, dismissal and focus;
// Vue owns the trigger/panel arrangement and the preset swatches.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { colorPickerPrimitive } from "@bevelo/core";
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
      onChange: attrs["onChange"],
      onValueChange: attrs["onValueChange"],
    }));
    return () => {
      void handle.revision.value;
      const state = handle.state as unknown as { open?: boolean };
      const open = state.open === true;
      const colors = (props.presets as readonly string[] | undefined) ?? [];

      const triggerSwatch = renderPart(handle, "trigger-swatch", { key: "trigger-swatch" });
      const partState = (handle.part("value") as { state?: { text?: string } } | undefined)?.state;
      const valueNode = renderPart(handle, "value", { key: "value" }, partState?.text ?? "");
      const trigger = renderPart(handle, "trigger", {
        key: "trigger",
      }, [triggerSwatch]);
      const areaThumb = renderPart(handle, "area-thumb", { key: "area-thumb" });
      const area = renderPart(handle, "area", { key: "area" }, [areaThumb]);
      const sliderThumb = renderPart(handle, "slider-thumb", { key: "slider-thumb" });
      const slider = renderPart(handle, "slider", { key: "slider" }, [sliderThumb]);
      const input = renderPart(handle, "input", { key: "input" });
      const preview = renderPart(handle, "preview", { key: "preview" });
      const slotContent = slots.default?.();
      const panelContent = renderPart(handle, "panel-content", { key: "panel-content" }, slotContent);
      const swatchItems: VNodeChild[] = colors.map((preset, index) =>
        renderPart(handle, "swatch-item", { key: preset + ":" + String(index) }, undefined, { index }),
      );
      const swatches = renderPart(handle, "swatches", { key: "swatches" }, swatchItems);

      const body = open
        ? h("div", { key: "body" }, [area, slider, input, swatches, preview])
        : null;
      const panel = renderPart(handle, "panel", {
        key: "panel",
        style: { ...BASE_STYLE },
      }, [h(Fragment, null, [body, panelContent])], { portal: true });

      const row = renderPart(handle, "row", { key: "row" }, [
        h(Fragment, null, [trigger, valueNode]),
      ]);
      return renderPart(handle, "root", attrs, [
        h(Fragment, null, [row, panel]),
      ]);
    };
  },
});

/** Props for `ColorPicker`. */
export type ColorPickerProps = InstanceType<typeof ColorPicker>["$props"];
