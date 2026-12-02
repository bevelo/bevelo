// Colour picker composed out of its parts. The picker is named with `label`, and
// the format values are the ones the colour model has: hex, rgb and hsl.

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
} from "@bevelo/react/color-picker";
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
  title: "Colour picker (composed parts)",
  description:
    "Colour picker composed out of parts: a saturation/brightness area with its thumb, a hue track, a hex field, the colour swatch and a list of presets.",
  spec: "APG: Slider",
  keyboard: [
    { keys: "Arrow keys on the area", does: "Left/Right changes saturation, Up/Down brightness; Shift makes the step ten times larger." },
    { keys: "Arrow keys on the hue track", does: "Moves the hue one degree, ten with Shift, and Home/End jump to the ends." },
    { keys: "Typing in the hex field", does: "Accepts any colour the kit parses - #rgb, #rrggbb, rgb() and hsl(); text that is not a colour is ignored." },
  ],
  notes: [
    "There is no eye-dropper part.",
    "The colour model carries an alpha it never edits and has no alpha surface, so <ColorPickerSlider channel=\"alpha\"> is refused at the call site; the slider takes the hue channel.",
    "The input is a hex field; its format prop writes the formatted value out as hex, rgb or hsl.",
    "A composed picker is a group of parts; the trigger and the portalled panel are the whole component's convenience form. The two forms never mix in one tree, which is why this page has no trigger to click.",
    "The parts are the model: the colours the ColorPickerSwatchItem parts name are the picker's presets, so the composed form needs no presets prop.",
    "The swatches list is box-less (display: contents) so the host lays it out; these examples wrap each list in a row slot.",
  ],
  examples: [
    {
      id: "color-picker-ported-basic",
      title: "Basic",
      description:
        "The area with its thumb, a row with the hue track and the swatch, a row with the hex field, and the preset swatches.",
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
            {/* The swatches list is box-less (display: contents), so the row
                slot lays it out. */}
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
        "The preset list, then one number input per rgb channel, each editing one channel of the current colour.",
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
        "The parts keep their values and lose their tab stops, and neither a press nor a key changes the colour.",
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
