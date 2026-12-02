<script lang="ts">
  // The colour itself, as a swatch a host can place.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="swatch" component="ColorPickerSwatch" {...props} />
