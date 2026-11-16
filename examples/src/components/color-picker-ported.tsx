// The reference kit's colour-picker examples, ported as written.
//
// These variants are the reference's `examples/components/color-picker/react/*.tsx`
// with the changes the kit forces: the import path, the parts the kit has no
// counterpart for left out (the eye dropper, the alpha track), and the props the
// kit spells differently (the picker is named with `label` rather than
// `aria-label`, and the format values are the ones the kit's colour model has -
// hex, rgb and hsl). The tree, the part names, the values and the copy are the
// reference's; every deviation is listed in `notes`, and the ones that are the
// kit's, not the example's, say so.

import { useState } from "react";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerChannelInput,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "@ui-kit/react/color-picker";
import type { ComponentDoc } from "../types";

const presets = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#0ea5e9",
  "#6366f1",
  "#a855f7",
  "#ec4899",
];

export const doc: ComponentDoc = {
  name: "color-picker-ported",
  title: "Colour picker (reference port)",
  description:
    "The reference kit's colour-picker examples, composed out of parts: a saturation/brightness area with its thumb, a hue track, a hex field, the colour swatch and a list of presets. This page exists to prove the part API against the reference, so it is the reference's markup rather than a second tutorial.",
  spec: "APG: Slider",
  keyboard: [
    { keys: "Arrow keys on the area", does: "Left/Right changes saturation, Up/Down brightness; Shift makes the step ten times larger." },
    { keys: "Arrow keys on the hue track", does: "Moves the hue one degree, ten with Shift, and Home/End jump to the ends." },
    { keys: "Typing in the hex field", does: "Accepts any colour the kit parses - #rgb, #rrggbb, rgb() and hsl(); text that is not a colour is ignored." },
  ],
  notes: [
    "Ported from the reference's examples/components/color-picker/react: the markup, the part names, the values and the copy are the reference's; only the import path changed in the parts.",
    "Deviation: the reference's basic example places <ColorPickerEyeDropper>. The kit has no eye-dropper part, so the port leaves it out; the row keeps the swatch and the tracks it can render.",
    "Deviation: the reference's basic example composes a hue track and an alpha track. The kit's colour model carries an alpha it never edits and has no alpha surface, so <ColorPickerSlider channel=\"alpha\"> is refused at the call site and the port writes the hue track only.",
    "Deviation: the reference's format select switches hex / srgb / hsl / oklch and the input follows it. The kit's input is a hex field and its format prop writes the formatted value out (hex, rgb or hsl), so the port keeps the picker in hex and leaves the select out.",
    "Deviation: a composed picker is a group of parts; the trigger and the portalled panel are the whole component's convenience form. The two forms never mix in one tree, which is why the port has no trigger to click.",
    "The parts are the model: the colours the ColorPickerSwatchItem parts name are the picker's presets, so the composed form needs no presets prop.",
    "Deviation: the reference's stylesheet grids the swatches list itself. The kit leaves the list box-less (display: contents) and lets the host lay it out, so the port wraps each list in the reference's own row slot; the parts inside it are unchanged.",
  ],
  examples: [
    {
      id: "color-picker-ported-basic",
      title: "Basic",
      description:
        "The reference's basic example: the area with its thumb, a row with the hue track and the swatch, a row with the hex field, and the preset swatches.",
      render() {
        const [value, setValue] = useState("#0ea5e9");
        return (
          <ColorPicker label="Brand color" value={value} onChange={setValue}>
            <ColorPickerArea>
              <ColorPickerAreaThumb />
            </ColorPickerArea>
            <div data-slot="row">
              <div data-slot="color-picker-sliders">
                <ColorPickerSlider channel="hue">
                  <ColorPickerSliderThumb />
                </ColorPickerSlider>
              </div>
              <ColorPickerSwatch />
            </div>
            <div data-slot="row">
              <ColorPickerInput aria-label="Color" />
            </div>
            {/* Deviation: the reference's stylesheet grids the swatches list
                itself; the kit leaves the list box-less (display: contents) and
                lets the host lay it out, so the port puts it in the reference's
                own row slot. */}
            <div data-slot="row">
              <ColorPickerSwatches aria-label="Presets">
                {presets.map((preset) => (
                  <ColorPickerSwatchItem key={preset} value={preset} />
                ))}
              </ColorPickerSwatches>
            </div>
          </ColorPicker>
        );
      },
    },
    {
      id: "color-picker-ported-swatches",
      title: "Swatches and channel inputs",
      description:
        "The reference's swatches example: the preset list, then one number input per rgb channel, each editing one channel of the current colour.",
      render() {
        return (
          <ColorPicker label="Label color" format="hex" defaultValue="#0ea5e9">
            <div data-slot="row">
              <ColorPickerSwatches aria-label="Presets">
                {presets.map((preset) => (
                  <ColorPickerSwatchItem key={preset} value={preset} />
                ))}
              </ColorPickerSwatches>
            </div>
            <div data-slot="row">
              <ColorPickerChannelInput channel="red" />
              <ColorPickerChannelInput channel="green" />
              <ColorPickerChannelInput channel="blue" />
            </div>
          </ColorPicker>
        );
      },
    },
    {
      id: "color-picker-ported-disabled",
      title: "Disabled",
      description:
        "The reference's disabled example: the parts keep their values and lose their tab stops, and neither a press nor a key changes the colour.",
      render() {
        return (
          <ColorPicker label="Brand color" defaultValue="#0ea5e9" disabled>
            <ColorPickerArea>
              <ColorPickerAreaThumb />
            </ColorPickerArea>
            <ColorPickerSlider channel="hue">
              <ColorPickerSliderThumb />
            </ColorPickerSlider>
            <ColorPickerInput aria-label="Hex" />
          </ColorPicker>
        );
      },
    },
  ],
};
