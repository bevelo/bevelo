<script lang="ts">
  import {
    ColorPicker,
    ColorPickerAlphaThumb,
    ColorPickerArea,
    ColorPickerAreaThumb,
    ColorPickerChannelInput,
    ColorPickerSlider,
    ColorPickerSwatches,
    ColorPickerSwatchItem,
  } from "../src/index";

  let { onChange }: { onChange: (value: string) => void } = $props();
</script>

<ColorPicker parts defaultValue="#ff0000" presets={["#0000ff"]} label="Accent" {onChange}>
  <ColorPickerArea class="pad"><ColorPickerAreaThumb /></ColorPickerArea>
  <ColorPickerSlider channel="alpha"><ColorPickerAlphaThumb /></ColorPickerSlider>
  <ColorPickerSwatches><ColorPickerSwatchItem value="#0000ff" /></ColorPickerSwatches>
  <ColorPickerChannelInput channel="green" />
</ColorPicker>
