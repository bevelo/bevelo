<!--
  The Svelte port of components/color-picker/react/composed.tsx (color-picker-composed): the same
  parts and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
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
  } from "@bevelo/svelte";

  const presets = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899"];
  let color = $state("#0ea5e9");
  let format = $state<"hex" | "rgb" | "hsl" | "oklch">("hex");
</script>

<div class="stack">
  <ColorPicker bind:value={color} parts label="Brand colour" {format} {presets}>
    <ColorPickerArea><ColorPickerAreaThumb /></ColorPickerArea>
    <div class="row">
      <ColorPickerEyeDropper aria-label="Pick from screen" />
      <div data-slot="color-picker-sliders">
        <ColorPickerSlider channel="hue"><ColorPickerSliderThumb /></ColorPickerSlider>
        <ColorPickerSlider channel="alpha"><ColorPickerAlphaThumb /></ColorPickerSlider>
      </div>
      <ColorPickerSwatch />
    </div>
    <div class="row">
      <select bind:value={format} aria-label="Format">
        <option value="hex">Hex</option>
        <option value="rgb">RGB</option>
        <option value="hsl">HSL</option>
        <option value="oklch">OKLCH</option>
      </select>
      <ColorPickerInput aria-label="Color" />
    </div>
    <ColorPickerSwatches aria-label="Presets">
      {#each presets as preset (preset)}
        <ColorPickerSwatchItem value={preset} />
      {/each}
    </ColorPickerSwatches>
  </ColorPicker>
  <p class="muted" data-log>reported: {color}</p>
</div>
