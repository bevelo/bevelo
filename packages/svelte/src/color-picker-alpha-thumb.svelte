<script lang="ts">
  // The mark on the alpha track.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="alpha-slider-thumb" component="ColorPickerAlphaThumb" {...props} />
