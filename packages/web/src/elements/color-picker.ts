// <bevelo-color-picker> — strict custom element: a swatch trigger and the value
// text in the host, and a panel portalled to the layer root with the
// saturation area, hue slider, text input, presets and preview. Light-DOM
// children render at the end of the panel. Form-associated: the color is
// submitted in its `format` under the host's `name`.
//
// @experimental — the distribution's shape may change in any minor release.

import { colorPickerPrimitive } from "@bevelo/core/primitives/color-picker";
import type { Child } from "@bevelo/core";
import { defineStrictElement, portalled } from "../strict/element";
import { formField } from "../strict/form-value";

const PANEL_STYLE = "position: fixed; left: 0; top: 0;";

export const UiColorPickerElement = defineStrictElement(colorPickerPrimitive, {
  tag: "bevelo-color-picker",
  form: formField("value"),
  events: {
    onChange: "bevelo-change",
  },
  compose: ({ part, slot, instance, options }) => {
    const open = (instance.get() as { open?: boolean }).open === true;
    const presets = (options.presets ?? []) as readonly string[];
    const text = (instance.part("value")?.state as { text?: string } | undefined)?.text ?? "";
    const row = part("row", [part("trigger", [part("trigger-swatch")]), part("value", [text])]);
    const body: Child[] = open
      ? [
          part("area", [part("area-thumb")]),
          part("slider", [part("slider-thumb")]),
          part("input"),
          part("swatches", presets.map((preset, index) => part("swatch-item", [], { key: `${preset}:${index}` }, { index }))),
          part("preview"),
        ]
      : [];
    const panel = part("panel", [...body, part("panel-content", slot)], { style: PANEL_STYLE });
    return [part("root", [row]), portalled(panel)];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-color-picker": InstanceType<typeof UiColorPickerElement>;
  }
}
