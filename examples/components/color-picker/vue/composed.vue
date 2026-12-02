<!--
  The Vue version of components/color-picker/react/composed.tsx (color-picker-composed): the same
  parts and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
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
  } from "@bevelo/vue";

  const presets = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899"];
  const color = ref("#0ea5e9");
  const format = ref<"hex" | "rgb" | "hsl" | "oklch">("hex");
</script>

<template>
  <div class="stack">
    <ColorPicker v-model="color" parts label="Brand colour" :format="format" :presets="presets">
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
        <select v-model="format" aria-label="Format">
          <option value="hex">Hex</option>
          <option value="rgb">RGB</option>
          <option value="hsl">HSL</option>
          <option value="oklch">OKLCH</option>
        </select>
        <ColorPickerInput aria-label="Color" />
      </div>
      <ColorPickerSwatches aria-label="Presets">
        <ColorPickerSwatchItem v-for="preset in presets" :key="preset" :value="preset" />
      </ColorPickerSwatches>
    </ColorPicker>
    <p class="muted" data-log>reported: {{ color }}</p>
  </div>
</template>
