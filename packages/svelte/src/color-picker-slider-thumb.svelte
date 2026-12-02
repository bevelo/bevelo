<script lang="ts">
  // The mark on the hue track.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="slider-thumb" component="ColorPickerSliderThumb" {...props} />
