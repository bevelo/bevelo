// The Solid port of components/color-picker/react/composed.tsx (color-picker-composed): the same
// parts and visible behaviour, using @bevelo/solid.
import { For, createSignal } from "solid-js";
import {
  ColorPicker,
  ColorPickerAlphaThumb,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "@bevelo/solid";

const PRESETS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899"];

/** The parts are the picker: nothing sits behind a trigger. */
export function Example() {
  const [value, setValue] = createSignal("#0ea5e9");
  const [format, setFormat] = createSignal<"hex" | "rgb" | "hsl" | "oklch">("hex");
  return (
    <div class="stack">
      <ColorPicker label="Brand colour" format={format()} value={value()} presets={PRESETS} onChange={setValue}>
        <ColorPickerArea>
          <ColorPickerAreaThumb />
        </ColorPickerArea>
        <div class="row">
          <ColorPickerEyeDropper aria-label="Pick from screen" />
          <div data-slot="color-picker-sliders">
            <ColorPickerSlider channel="hue">
              <ColorPickerSliderThumb />
            </ColorPickerSlider>
            <ColorPickerSlider channel="alpha">
              <ColorPickerAlphaThumb />
            </ColorPickerSlider>
          </div>
          <ColorPickerSwatch />
        </div>
        <div class="row">
          <select
            aria-label="Format"
            value={format()}
            onChange={(event) => setFormat(event.currentTarget.value as "hex" | "rgb" | "hsl" | "oklch")}
          >
            <option value="hex">Hex</option>
            <option value="rgb">RGB</option>
            <option value="hsl">HSL</option>
            <option value="oklch">OKLCH</option>
          </select>
          <ColorPickerInput aria-label="Color" />
        </div>
        <ColorPickerSwatches aria-label="Presets">
          <For each={PRESETS}>{(preset) => <ColorPickerSwatchItem value={preset} />}</For>
        </ColorPickerSwatches>
      </ColorPicker>
      <p class="muted" data-log>
        reported: {value()}
      </p>
    </div>
  );
}
