<script lang="ts">
  // The list that holds the preset colours.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="swatches" component="ColorPickerSwatches" {...props} />
